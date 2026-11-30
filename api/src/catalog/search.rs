//! Ricerca veloce nei titoli di film, anime e serie TV (barra di ricerca del sito).

use std::collections::HashMap;

use axum::{
    extract::{Query, State},
    response::IntoResponse,
};
use serde::{Deserialize, Serialize};

use super::kind::Kind;
use crate::{
    cache::{self, JsonBody},
    error::{AppError, AppResult},
    fmt,
    state::AppState,
};

const MIN_CHARS: usize = 2;
const MAX_RESULTS: i64 = 24;

#[derive(Debug, Deserialize)]
pub struct SearchQuery {
    #[serde(default, alias = "media")]
    q: String,
}

#[derive(Debug, Serialize)]
struct Genres {
    generi: Vec<String>,
}

/// Stesso formato di `/live_search/` di Django.
#[derive(Debug, Serialize)]
struct ResultOut {
    id: String,
    url: String,
    titolo: String,
    voto: Option<f64>,
    lingua: String,
    immagine_poster: Option<String>,
    data_uscita: Option<String>,
    genere: Genres,
}

/// `GET /api/cerca/?q=...` → `{"data": [...]}`: prima i titoli che iniziano con il testo cercato,
/// poi i più visti. Solo titoli pubblicati.
pub async fn search(State(state): State<AppState>, Query(query): Query<SearchQuery>) -> AppResult<impl IntoResponse> {
    let q: String = query.q.split_whitespace().collect::<Vec<_>>().join(" ");
    if q.chars().count() < MIN_CHARS {
        return Ok(JsonBody { body: r#"{"data":[]}"#.to_string(), public: true });
    }
    if q.chars().count() > 100 {
        return Err(AppError::BadRequest("Testo di ricerca troppo lungo.".into()));
    }
    let key = cache::catalog_key(&state, &format!("cerca:{}", q.to_lowercase())).await;
    if let Some(body) = cache::get(&state, &key).await {
        return Ok(JsonBody { body, public: true });
    }

    let parts: Vec<String> = Kind::ALL
        .iter()
        .map(|k| {
            format!(
                "SELECT '{path}' AS kind, id, titolo, slug, voto, lingua, immagine_poster, data_uscita, visualizzazioni
                 FROM {table} WHERE NOT bozza AND strpos(lower(titolo), lower($1)) > 0",
                path = k.path(),
                table = k.table()
            )
        })
        .collect();
    let sql = format!(
        "SELECT * FROM ({}) t ORDER BY (lower(titolo) LIKE lower($2) || '%') DESC, visualizzazioni DESC, titolo LIMIT $3",
        parts.join(" UNION ALL ")
    );
    type Row = (String, i32, String, Option<String>, Option<f64>, String, Option<String>, Option<String>, i32);
    let escaped = q.replace('\\', "\\\\").replace('%', "\\%").replace('_', "\\_");
    let rows: Vec<Row> = sqlx::query_as(&sql).bind(&q).bind(&escaped).bind(MAX_RESULTS).fetch_all(&state.pg).await?;

    // Generi di tutti i risultati con una query per tipo
    let mut genres: HashMap<(&'static str, i32), Vec<String>> = HashMap::new();
    for kind in Kind::ALL {
        let ids: Vec<i32> = rows.iter().filter(|r| r.0 == kind.path()).map(|r| r.1).collect();
        if ids.is_empty() {
            continue;
        }
        let (genre_table, link_table, media_col, genre_col) = kind.genre_tables();
        let found: Vec<(i32, String)> = sqlx::query_as(&format!(
            "SELECT l.{media_col}, g.genere FROM {link_table} l JOIN {genre_table} g ON g.id = l.{genre_col}
             WHERE l.{media_col} = ANY($1) ORDER BY g.id"
        ))
        .bind(&ids)
        .fetch_all(&state.pg)
        .await?;
        for (id, genere) in found {
            genres.entry((kind.path(), id)).or_default().push(genere);
        }
    }

    let media = state.cfg.media_base_url.as_str();
    let data: Vec<ResultOut> = rows
        .into_iter()
        .filter_map(|(kind, id, titolo, slug, voto, lingua, poster, anno, _)| {
            let kind = Kind::from_path(&kind)?;
            Some(ResultOut {
                id: format!("{}-{id}", kind.path()),
                url: kind.absolute_url(slug.as_deref().unwrap_or_default()),
                titolo,
                voto,
                lingua,
                immagine_poster: fmt::media_url(media, poster.as_deref()),
                data_uscita: anno,
                genere: Genres { generi: genres.remove(&(kind.path(), id)).unwrap_or_default() },
            })
        })
        .collect();
    let body = serde_json::to_string(&serde_json::json!({ "data": data })).map_err(|e| AppError::Internal(e.into()))?;
    cache::set(&state, &key, &body).await;
    Ok(JsonBody { body, public: true })
}
