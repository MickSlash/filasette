use std::collections::HashMap;

use axum::{
    extract::{Path, Query, RawQuery, State},
    response::IntoResponse,
    Json,
};
use serde::Deserialize;
use serde_json::json;

use super::{
    kind::Kind,
    model::{MediaOut, Page},
    repo::{self, ListFilters, PAGE_SIZE},
};
use crate::{
    auth::{MaybeViewer, Viewer},
    cache::{self, JsonBody},
    error::{AppError, AppResult},
    state::AppState,
};

/// Le risposte di un anonimo sono uguali per tutti (cache Redis + CDN). Per un utente loggato
/// cambiano `is_favorite` e, per lo staff, le bozze: si calcolano ogni volta.
fn is_shared(viewer: &Option<Viewer>) -> bool {
    viewer.is_none()
}

fn include_drafts(viewer: &Option<Viewer>) -> bool {
    viewer.as_ref().is_some_and(|v| v.is_staff)
}

fn profilo_of(viewer: &Option<Viewer>) -> Option<i32> {
    viewer.as_ref().and_then(|v| v.profilo_id)
}

fn kind_from(segment: &str) -> AppResult<Kind> {
    Kind::from_path(segment).ok_or(AppError::NotFound)
}

fn parse_page(raw: Option<&str>) -> AppResult<i64> {
    let page = match raw {
        None | Some("") => 1,
        Some(p) => p.parse().map_err(|_| AppError::InvalidPage)?,
    };
    if page < 1 {
        return Err(AppError::InvalidPage);
    }
    Ok(page)
}

/// URL di un'altra pagina, come DRF: stessi parametri (ordinati), `page` cambiato o tolto per la prima.
fn page_url(base: &str, path: &str, raw_query: Option<&str>, page: i64) -> String {
    let mut pairs: Vec<&str> = raw_query
        .unwrap_or_default()
        .split('&')
        .filter(|p| !p.is_empty() && p.split('=').next() != Some("page"))
        .collect();
    let page_pair = format!("page={page}");
    if page > 1 {
        pairs.push(&page_pair);
    }
    pairs.sort_by_key(|p| p.split('=').next().unwrap_or_default().to_string());
    let query = pairs.join("&");
    if query.is_empty() {
        format!("{base}/{path}/")
    } else {
        format!("{base}/{path}/?{query}")
    }
}

fn to_body<T: serde::Serialize>(value: &T) -> AppResult<String> {
    serde_json::to_string(value).map_err(|e| AppError::Internal(e.into()))
}

#[derive(Debug, Deserialize)]
pub struct ListQuery {
    page: Option<String>,
    voto: Option<String>,
    generi: Option<String>,
    order_by: Option<String>,
    lingua: Option<String>,
}

/// `GET /api/{film|anime|serietv}/`: lista paginata con filtri e ordinamento.
pub async fn list(
    State(state): State<AppState>,
    Path(segment): Path<String>,
    MaybeViewer(viewer): MaybeViewer,
    RawQuery(raw_query): RawQuery,
    Query(query): Query<ListQuery>,
) -> AppResult<JsonBody> {
    let kind = kind_from(&segment)?;
    let page = parse_page(query.page.as_deref())?;
    let voto = match query.voto.as_deref().map(str::trim).filter(|v| !v.is_empty()) {
        Some(v) => Some(v.parse::<f64>().map_err(|_| AppError::BadRequest("Il parametro voto deve essere un numero.".into()))?),
        None => None,
    };
    let generi: Option<Vec<String>> = query
        .generi
        .as_deref()
        .map(|g| g.split(',').map(str::trim).filter(|s| !s.is_empty()).map(String::from).collect::<Vec<_>>())
        .filter(|g| !g.is_empty());
    let lingua = query.lingua.filter(|l| !l.trim().is_empty());
    let order_by = repo::normalize_order(query.order_by.as_deref()).to_string();

    let shared = is_shared(&viewer);
    let cache_key = cache::catalog_key(
        &state,
        &format!(
            "list:{}:{page}:{}:{}:{}:{order_by}",
            kind.path(),
            voto.map(|v| v.to_string()).unwrap_or_default(),
            generi.as_ref().map(|g| g.join(",")).unwrap_or_default(),
            lingua.as_deref().unwrap_or_default().to_lowercase(),
        ),
    )
    .await;
    if shared {
        if let Some(body) = cache::get(&state, &cache_key).await {
            return Ok(JsonBody { body, public: true });
        }
    }

    let filters = ListFilters { voto, generi, lingua, order_by, include_drafts: include_drafts(&viewer) };
    let (count, rows) = repo::fetch_page(&state.pg, kind, &filters, page).await?;
    let last_page = ((count + PAGE_SIZE - 1) / PAGE_SIZE).max(1);
    if page > last_page {
        return Err(AppError::InvalidPage);
    }
    let results = repo::assemble(&state, kind, rows, profilo_of(&viewer)).await?;

    let base = state.cfg.public_api_base.as_str();
    let body = to_body(&Page {
        count,
        next: (page < last_page).then(|| page_url(base, kind.path(), raw_query.as_deref(), page + 1)),
        previous: (page > 1).then(|| page_url(base, kind.path(), raw_query.as_deref(), page - 1)),
        results,
    })?;
    if shared {
        cache::set(&state, &cache_key, &body).await;
    }
    Ok(JsonBody { body, public: shared })
}

/// `GET /api/{film|anime|serietv}/{slug}/`: dettaglio di un titolo.
pub async fn detail(
    State(state): State<AppState>,
    Path((segment, slug)): Path<(String, String)>,
    MaybeViewer(viewer): MaybeViewer,
) -> AppResult<JsonBody> {
    let kind = kind_from(&segment)?;
    let shared = is_shared(&viewer);
    let cache_key = cache::catalog_key(&state, &format!("detail:{}:{slug}", kind.path())).await;
    if shared {
        if let Some(body) = cache::get(&state, &cache_key).await {
            return Ok(JsonBody { body, public: true });
        }
    }

    let row = repo::fetch_by_slug(&state.pg, kind, &slug, include_drafts(&viewer))
        .await?
        .ok_or(AppError::NotFound)?;
    let mut items = repo::assemble(&state, kind, vec![row], profilo_of(&viewer)).await?;
    let body = to_body(&items.pop())?;
    if shared {
        cache::set(&state, &cache_key, &body).await;
    }
    Ok(JsonBody { body, public: shared })
}

/// Contenuti di tipi diversi nell'ordine indicato: una query per tipo, poi riordino.
pub async fn assemble_mixed(state: &AppState, order: &[(String, i32)], profilo: Option<i32>) -> AppResult<Vec<MediaOut>> {
    let mut out_by_key: HashMap<(&str, i32), MediaOut> = HashMap::new();
    for kind in Kind::ALL {
        let ids: Vec<i32> = order.iter().filter(|(k, _)| k == kind.path()).map(|(_, id)| *id).collect();
        let rows = repo::fetch_by_ids(&state.pg, kind, &ids, false).await?;
        for item in repo::assemble(state, kind, rows, profilo).await? {
            out_by_key.insert((kind.path(), item.id), item);
        }
    }
    Ok(order.iter().filter_map(|(k, id)| out_by_key.remove(&(k.as_str(), *id))).collect())
}

#[derive(Debug, Deserialize)]
pub struct MediaFilterQuery {
    filter_by: Option<String>,
    items: Option<String>,
    page: Option<String>,
}

/// `GET /api/media_filter/?filter_by=visualizzazioni|creato_in_data&items=60`:
/// film, anime e serie insieme, ordinati per popolarità o novità (homepage).
pub async fn media_filter(
    State(state): State<AppState>,
    MaybeViewer(viewer): MaybeViewer,
    RawQuery(raw_query): RawQuery,
    Query(query): Query<MediaFilterQuery>,
) -> AppResult<JsonBody> {
    let by_recent = query.filter_by.as_deref() == Some("creato_in_data");
    let items: i64 = query.items.as_deref().and_then(|i| i.parse().ok()).filter(|i| *i > 0).unwrap_or(60).min(500);
    let page = parse_page(query.page.as_deref())?;

    let shared = is_shared(&viewer);
    let cache_key = cache::catalog_key(&state, &format!("media_filter:{by_recent}:{items}:{page}")).await;
    if shared {
        if let Some(body) = cache::get(&state, &cache_key).await {
            return Ok(JsonBody { body, public: true });
        }
    }

    let order = repo::media_filter_ids(&state.pg, by_recent, items).await?;
    if order.is_empty() {
        return Ok(JsonBody { body: "{}".into(), public: shared });
    }
    let count = order.len() as i64;
    let last_page = ((count + PAGE_SIZE - 1) / PAGE_SIZE).max(1);
    if page > last_page {
        return Err(AppError::InvalidPage);
    }
    let start = ((page - 1) * PAGE_SIZE) as usize;
    let slice = &order[start..(start + PAGE_SIZE as usize).min(order.len())];
    let results = assemble_mixed(&state, slice, profilo_of(&viewer)).await?;

    let base = state.cfg.public_api_base.as_str();
    let body = to_body(&Page {
        count,
        next: (page < last_page).then(|| page_url(base, "media_filter", raw_query.as_deref(), page + 1)),
        previous: (page > 1).then(|| page_url(base, "media_filter", raw_query.as_deref(), page - 1)),
        results,
    })?;
    if shared {
        cache::set(&state, &cache_key, &body).await;
    }
    Ok(JsonBody { body, public: shared })
}

/// `GET /api/latest_comments/`: ultimi commenti del sito (homepage).
pub async fn latest_comments(State(state): State<AppState>) -> AppResult<JsonBody> {
    let cache_key = cache::catalog_key(&state, "latest_comments").await;
    if let Some(body) = cache::get(&state, &cache_key).await {
        return Ok(JsonBody { body, public: true });
    }
    let comments = repo::latest_comments(&state, 50).await?;
    let body = to_body(&json!({ "latest_comments": comments }))?;
    cache::set(&state, &cache_key, &body).await;
    Ok(JsonBody { body, public: true })
}

/// `GET /api/anime_stats/`: quanti anime pubblicati sono doppiati (ITA) e sottotitolati (SUB-ITA).
pub async fn anime_stats(State(state): State<AppState>) -> AppResult<JsonBody> {
    let cache_key = cache::catalog_key(&state, "anime_stats").await;
    if let Some(body) = cache::get(&state, &cache_key).await {
        return Ok(JsonBody { body, public: true });
    }
    let (dubbed, subbed): (i64, i64) = sqlx::query_as(
        r#"SELECT count(*) FILTER (WHERE upper(lingua) = 'ITA'), count(*) FILTER (WHERE upper(lingua) IN ('SUB-ITA', 'SUB'))
           FROM "Anime_anime" WHERE NOT bozza"#,
    )
    .fetch_one(&state.pg)
    .await?;
    let body = json!({ "dubbed_count": dubbed, "subbed_count": subbed }).to_string();
    cache::set(&state, &cache_key, &body).await;
    Ok(JsonBody { body, public: true })
}

#[derive(Debug, Deserialize)]
pub struct PosterQuery {
    media_type: Option<String>,
}

/// `GET /api/media_poster/?media_type=film`: poster per gli sfondi delle pagine catalogo.
pub async fn media_poster(State(state): State<AppState>, Query(query): Query<PosterQuery>) -> AppResult<impl IntoResponse> {
    let Some(kind) = query.media_type.as_deref().and_then(Kind::from_path) else {
        return Ok((
            axum::http::StatusCode::BAD_REQUEST,
            Json(json!({ "error": "Tipo di media non valido." })),
        )
            .into_response());
    };
    let cache_key = cache::catalog_key(&state, &format!("posters:{}", kind.path())).await;
    if let Some(body) = cache::get(&state, &cache_key).await {
        return Ok(JsonBody { body, public: true }.into_response());
    }
    let urls = repo::poster_urls(&state, kind).await?;
    if urls.is_empty() {
        return Ok((
            axum::http::StatusCode::NOT_FOUND,
            Json(json!({ "error": "Immagine poster non disponibile." })),
        )
            .into_response());
    }
    let body = json!({ "poster_urls": urls }).to_string();
    cache::set(&state, &cache_key, &body).await;
    Ok(JsonBody { body, public: true }.into_response())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn url_delle_pagine_come_drf() {
        let base = "https://api.example.com/api";
        assert_eq!(page_url(base, "film", None, 2), "https://api.example.com/api/film/?page=2");
        assert_eq!(page_url(base, "film", Some("page=2"), 1), "https://api.example.com/api/film/");
        assert_eq!(
            page_url(base, "anime", Some("page=2&order_by=titolo&generi=Azione"), 3),
            "https://api.example.com/api/anime/?generi=Azione&order_by=titolo&page=3"
        );
    }
}
