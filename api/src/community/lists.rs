//! Liste personali: film, serie e anime insieme, con un nome e una descrizione.
//!
//! Ogni lista ha un indirizzo breve (`slug`, casuale) e una visibilità:
//! - `privata`: la vede solo chi l'ha fatta;
//! - `link`: chi ha il link (non compare nel profilo);
//! - `pubblica`: anche nel profilo pubblico.

use std::collections::HashMap;

use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    Json,
};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use super::profile::{card, CardOut, CardRow, CARD_COLUMNS};
use crate::{
    auth::{MaybeViewer, RequireUser},
    cache,
    catalog::kind::Kind,
    error::{AppError, AppResult},
    fmt,
    state::AppState,
    util::{self, JsonOrForm},
};

const MAX_LISTS: i64 = 50;
const MAX_ITEMS: i64 = 500;
const MAX_NAME: usize = 60;
const MAX_DESCRIPTION: usize = 300;
const VISIBILITIES: [&str; 3] = ["privata", "link", "pubblica"];
/// Locandine per l'anteprima di una lista
const COVERS: usize = 4;

pub async fn ensure_schema(state: &AppState) -> AppResult<()> {
    sqlx::query(
        r#"CREATE TABLE IF NOT EXISTS lc_lists (
               id bigserial PRIMARY KEY,
               profilo_id integer NOT NULL,
               slug text NOT NULL UNIQUE,
               nome text NOT NULL,
               descrizione text NOT NULL DEFAULT '',
               visibilita text NOT NULL DEFAULT 'link',
               creato timestamptz NOT NULL DEFAULT now(),
               aggiornato timestamptz NOT NULL DEFAULT now()
           )"#,
    )
    .execute(&state.pg)
    .await?;
    sqlx::query("CREATE INDEX IF NOT EXISTS lc_lists_profilo_idx ON lc_lists (profilo_id)").execute(&state.pg).await?;
    sqlx::query(
        r#"CREATE TABLE IF NOT EXISTS lc_list_items (
               list_id bigint NOT NULL REFERENCES lc_lists(id) ON DELETE CASCADE,
               kind text NOT NULL,
               media_id integer NOT NULL,
               posizione integer NOT NULL,
               aggiunto timestamptz NOT NULL DEFAULT now(),
               PRIMARY KEY (list_id, kind, media_id)
           )"#,
    )
    .execute(&state.pg)
    .await?;
    Ok(())
}

/// Lista in breve: per il profilo e per il menu "Aggiungi a una lista".
#[derive(Debug, Serialize)]
pub struct ListSummary {
    slug: String,
    nome: String,
    descrizione: String,
    visibilita: String,
    conteggio: i64,
    /// Locandine dei primi titoli (fino a 4)
    copertine: Vec<String>,
    aggiornato: DateTime<Utc>,
    /// Il titolo chiesto è già nella lista (solo nel menu)
    #[serde(skip_serializing_if = "Option::is_none")]
    contiene: Option<bool>,
}

type SummaryRow = (i64, String, String, String, String, i64, DateTime<Utc>);

/// Locandine dei primi titoli di ogni lista (titoli pubblicati, in ordine).
async fn covers(state: &AppState, ids: &[i64]) -> AppResult<HashMap<i64, Vec<String>>> {
    let mut out: HashMap<i64, Vec<String>> = HashMap::new();
    if ids.is_empty() {
        return Ok(out);
    }
    let parts: Vec<String> = Kind::ALL
        .iter()
        .map(|k| {
            format!(
                "SELECT i.list_id, i.posizione, m.immagine_poster FROM lc_list_items i JOIN {t} m ON m.id = i.media_id
                 WHERE i.kind = '{p}' AND i.list_id = ANY($1) AND NOT m.bozza",
                t = k.table(),
                p = k.path()
            )
        })
        .collect();
    let sql = format!("SELECT list_id, poster FROM (SELECT list_id, immagine_poster AS poster, row_number() OVER (PARTITION BY list_id ORDER BY posizione) AS n FROM ({}) x) y WHERE n <= {COVERS}", parts.join(" UNION ALL "));
    let rows: Vec<(i64, Option<String>)> = sqlx::query_as(&sql).bind(ids).fetch_all(&state.pg).await?;
    for (list, poster) in rows {
        if let Some(url) = fmt::media_url(&state.cfg.media_base_url, poster.as_deref()) {
            out.entry(list).or_default().push(url);
        }
    }
    Ok(out)
}

/// Liste di un profilo; `only_public` per chi guarda il profilo di un altro.
pub async fn summaries(state: &AppState, profilo: i32, only_public: bool, contains: Option<(Kind, i32)>) -> AppResult<Vec<ListSummary>> {
    let rows: Vec<SummaryRow> = sqlx::query_as(
        "SELECT l.id, l.slug, l.nome, l.descrizione, l.visibilita,
                (SELECT count(*) FROM lc_list_items i WHERE i.list_id = l.id), l.aggiornato
         FROM lc_lists l WHERE l.profilo_id = $1 AND (NOT $2 OR l.visibilita = 'pubblica')
         ORDER BY l.aggiornato DESC",
    )
    .bind(profilo)
    .bind(only_public)
    .fetch_all(&state.pg)
    .await?;
    let ids: Vec<i64> = rows.iter().map(|r| r.0).collect();
    let mut images = covers(state, &ids).await?;
    let inside: Vec<i64> = match contains {
        Some((kind, media)) => sqlx::query_as::<_, (i64,)>("SELECT list_id FROM lc_list_items WHERE list_id = ANY($1) AND kind = $2 AND media_id = $3")
            .bind(&ids)
            .bind(kind.path())
            .bind(media)
            .fetch_all(&state.pg)
            .await?
            .into_iter()
            .map(|r| r.0)
            .collect(),
        None => Vec::new(),
    };
    Ok(rows
        .into_iter()
        .map(|(id, slug, nome, descrizione, visibilita, conteggio, aggiornato)| ListSummary {
            slug,
            nome,
            descrizione,
            visibilita,
            conteggio,
            copertine: images.remove(&id).unwrap_or_default(),
            aggiornato,
            contiene: contains.map(|_| inside.contains(&id)),
        })
        .collect())
}

fn profilo_of(viewer: &crate::auth::Viewer) -> AppResult<i32> {
    viewer.profilo_id.ok_or(AppError::NotFound)
}

fn clean_name(nome: &str) -> AppResult<String> {
    let nome = nome.split_whitespace().collect::<Vec<_>>().join(" ");
    if nome.is_empty() {
        return Err(AppError::field("nome", "Dai un nome alla lista."));
    }
    if nome.chars().count() > MAX_NAME {
        return Err(AppError::field("nome", format!("Al massimo {MAX_NAME} caratteri.")));
    }
    Ok(nome)
}

fn clean_description(text: &str) -> AppResult<String> {
    let text = text.trim().to_string();
    if text.chars().count() > MAX_DESCRIPTION {
        return Err(AppError::field("descrizione", format!("Al massimo {MAX_DESCRIPTION} caratteri.")));
    }
    Ok(text)
}

fn clean_visibility(value: &str) -> AppResult<String> {
    VISIBILITIES
        .contains(&value)
        .then(|| value.to_string())
        .ok_or_else(|| AppError::field("visibilita", "Visibilità non valida."))
}

/// Il titolo esiste ed è pubblicato?
async fn title_exists(state: &AppState, kind: Kind, id: i32) -> AppResult<bool> {
    let row: Option<(i32,)> = sqlx::query_as(&format!("SELECT id FROM {} WHERE id = $1 AND NOT bozza", kind.table())).bind(id).fetch_optional(&state.pg).await?;
    Ok(row.is_some())
}

/// Aggiunge (in fondo) o toglie un titolo; `true` se la lista è cambiata.
async fn set_item(state: &AppState, list_id: i64, kind: Kind, media_id: i32, present: bool) -> AppResult<bool> {
    let changed = if present {
        let (count,): (i64,) = sqlx::query_as("SELECT count(*) FROM lc_list_items WHERE list_id = $1").bind(list_id).fetch_one(&state.pg).await?;
        if count >= MAX_ITEMS {
            return Err(AppError::Denied(format!("Una lista può avere al massimo {MAX_ITEMS} titoli.")));
        }
        sqlx::query(
            "INSERT INTO lc_list_items (list_id, kind, media_id, posizione)
             VALUES ($1, $2, $3, COALESCE((SELECT max(posizione) + 1 FROM lc_list_items WHERE list_id = $1), 0))
             ON CONFLICT DO NOTHING",
        )
        .bind(list_id)
        .bind(kind.path())
        .bind(media_id)
        .execute(&state.pg)
        .await?
        .rows_affected()
            > 0
    } else {
        sqlx::query("DELETE FROM lc_list_items WHERE list_id = $1 AND kind = $2 AND media_id = $3")
            .bind(list_id)
            .bind(kind.path())
            .bind(media_id)
            .execute(&state.pg)
            .await?
            .rows_affected()
            > 0
    };
    if changed {
        sqlx::query("UPDATE lc_lists SET aggiornato = now() WHERE id = $1").bind(list_id).execute(&state.pg).await?;
    }
    Ok(changed)
}

/// Lista del profilo che fa la richiesta (altrimenti 404: non si dice se esiste).
async fn own_list(state: &AppState, profilo: i32, slug: &str) -> AppResult<i64> {
    let row: Option<(i64,)> = sqlx::query_as("SELECT id FROM lc_lists WHERE slug = $1 AND profilo_id = $2").bind(slug).bind(profilo).fetch_optional(&state.pg).await?;
    Ok(row.ok_or(AppError::NotFound)?.0)
}

#[derive(Debug, Deserialize)]
pub struct MineQuery {
    tipo: Option<String>,
    id: Option<i32>,
}

/// `GET /api/liste/?tipo=&id=`: le mie liste (con `contiene` se si indica un titolo).
pub async fn mine(State(state): State<AppState>, RequireUser(viewer): RequireUser, Query(query): Query<MineQuery>) -> AppResult<Json<Value>> {
    let profilo = profilo_of(&viewer)?;
    let contains = match (query.tipo.as_deref().and_then(Kind::from_path), query.id) {
        (Some(kind), Some(id)) => Some((kind, id)),
        _ => None,
    };
    Ok(Json(json!({ "liste": summaries(&state, profilo, false, contains).await?, "massimo": MAX_LISTS })))
}

#[derive(Debug, Deserialize)]
pub struct CreateBody {
    nome: String,
    #[serde(default)]
    descrizione: String,
    visibilita: Option<String>,
    /// Titolo da mettere subito nella lista (dal menu "Aggiungi a una lista")
    tipo: Option<String>,
    id: Option<i32>,
}

/// `POST /api/liste/` `{nome, descrizione?, visibilita?, tipo?, id?}`
pub async fn create(State(state): State<AppState>, RequireUser(viewer): RequireUser, JsonOrForm(body): JsonOrForm<CreateBody>) -> AppResult<(StatusCode, Json<Value>)> {
    let profilo = profilo_of(&viewer)?;
    let nome = clean_name(&body.nome)?;
    let descrizione = clean_description(&body.descrizione)?;
    let visibilita = clean_visibility(body.visibilita.as_deref().unwrap_or("link"))?;
    let first = match (body.tipo.as_deref(), body.id) {
        (Some(tipo), Some(id)) => {
            let kind = Kind::from_path(tipo).ok_or_else(|| AppError::field("tipo", "Tipo non valido."))?;
            if !title_exists(&state, kind, id).await? {
                return Err(AppError::NotFound);
            }
            Some((kind, id))
        }
        _ => None,
    };
    let (count,): (i64,) = sqlx::query_as("SELECT count(*) FROM lc_lists WHERE profilo_id = $1").bind(profilo).fetch_one(&state.pg).await?;
    if count >= MAX_LISTS {
        return Err(AppError::Denied(format!("Puoi avere al massimo {MAX_LISTS} liste.")));
    }
    cache::rate_limit(&state, &format!("liste-nuove:{profilo}"), 20, 3600).await?;
    let slug = util::random_alnum(10);
    let (id,): (i64,) = sqlx::query_as("INSERT INTO lc_lists (profilo_id, slug, nome, descrizione, visibilita) VALUES ($1, $2, $3, $4, $5) RETURNING id")
        .bind(profilo)
        .bind(&slug)
        .bind(&nome)
        .bind(&descrizione)
        .bind(&visibilita)
        .fetch_one(&state.pg)
        .await?;
    if let Some((kind, media)) = first {
        set_item(&state, id, kind, media, true).await?;
    }
    Ok((StatusCode::CREATED, Json(json!({ "slug": slug, "nome": nome, "visibilita": visibilita }))))
}

#[derive(Debug, Serialize)]
struct Author {
    user: String,
    immagine_profilo: Option<String>,
}

/// `GET /api/liste/{slug}/`: la lista con i titoli. Le private solo per chi le ha fatte.
pub async fn detail(State(state): State<AppState>, MaybeViewer(viewer): MaybeViewer, Path(slug): Path<String>) -> AppResult<Json<Value>> {
    type Row = (i64, i32, String, String, String, DateTime<Utc>, DateTime<Utc>, String, String);
    let row: Option<Row> = sqlx::query_as(
        "SELECT l.id, l.profilo_id, l.nome, l.descrizione, l.visibilita, l.creato, l.aggiornato, u.username, p.immagine_profilo
         FROM lc_lists l JOIN core_profilo p ON p.id = l.profilo_id JOIN auth_user u ON u.id = p.user_id
         WHERE l.slug = $1 AND u.is_active",
    )
    .bind(&slug)
    .fetch_optional(&state.pg)
    .await?;
    let (id, owner, nome, descrizione, visibilita, creato, aggiornato, user, avatar) = row.ok_or(AppError::NotFound)?;
    let mine = viewer.as_ref().and_then(|v| v.profilo_id) == Some(owner);
    if visibilita == "privata" && !mine {
        return Err(AppError::NotFound);
    }

    let parts: Vec<String> = Kind::ALL
        .iter()
        .map(|k| {
            format!(
                "SELECT '{p}' AS kind, i.posizione, {CARD_COLUMNS} FROM lc_list_items i JOIN {t} m ON m.id = i.media_id
                 WHERE i.list_id = $1 AND i.kind = '{p}' AND NOT m.bozza",
                p = k.path(),
                t = k.table()
            )
        })
        .collect();
    let sql = format!("SELECT * FROM ({}) x ORDER BY posizione", parts.join(" UNION ALL "));
    type ItemRow = (String, i32, i32, String, Option<String>, Option<String>, Option<f64>, Option<String>);
    let rows: Vec<ItemRow> = sqlx::query_as(&sql).bind(id).fetch_all(&state.pg).await?;
    let titoli: Vec<CardOut> = rows
        .into_iter()
        .filter_map(|(kind, _, mid, titolo, slug, poster, voto, anno)| {
            let kind = Kind::from_path(&kind)?;
            let row: CardRow = (mid, titolo, slug, poster, voto, anno);
            Some(card(&state, kind, row))
        })
        .collect();

    Ok(Json(json!({
        "slug": slug,
        "nome": nome,
        "descrizione": descrizione,
        "visibilita": visibilita,
        "mia": mine,
        "autore": Author { user, immagine_profilo: fmt::media_url(&state.cfg.media_base_url, Some(&avatar)) },
        "creato": creato,
        "aggiornato": aggiornato,
        "titoli": titoli,
    })))
}

#[derive(Debug, Deserialize)]
pub struct UpdateBody {
    nome: Option<String>,
    descrizione: Option<String>,
    visibilita: Option<String>,
}

/// `PATCH /api/liste/{slug}/` `{nome?, descrizione?, visibilita?}`
pub async fn update(State(state): State<AppState>, RequireUser(viewer): RequireUser, Path(slug): Path<String>, JsonOrForm(body): JsonOrForm<UpdateBody>) -> AppResult<Json<Value>> {
    let profilo = profilo_of(&viewer)?;
    let id = own_list(&state, profilo, &slug).await?;
    let nome = body.nome.as_deref().map(clean_name).transpose()?;
    let descrizione = body.descrizione.as_deref().map(clean_description).transpose()?;
    let visibilita = body.visibilita.as_deref().map(clean_visibility).transpose()?;
    sqlx::query(
        "UPDATE lc_lists SET nome = COALESCE($2, nome), descrizione = COALESCE($3, descrizione), visibilita = COALESCE($4, visibilita), aggiornato = now() WHERE id = $1",
    )
    .bind(id)
    .bind(&nome)
    .bind(&descrizione)
    .bind(&visibilita)
    .execute(&state.pg)
    .await?;
    Ok(Json(json!({ "salvata": true })))
}

/// `DELETE /api/liste/{slug}/`
pub async fn remove(State(state): State<AppState>, RequireUser(viewer): RequireUser, Path(slug): Path<String>) -> AppResult<StatusCode> {
    let profilo = profilo_of(&viewer)?;
    let id = own_list(&state, profilo, &slug).await?;
    sqlx::query("DELETE FROM lc_lists WHERE id = $1").bind(id).execute(&state.pg).await?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Debug, Deserialize)]
pub struct ItemBody {
    tipo: String,
    id: i32,
    presente: bool,
}

/// `POST /api/liste/{slug}/titoli/` `{tipo, id, presente}`: mette o toglie un titolo.
pub async fn item(State(state): State<AppState>, RequireUser(viewer): RequireUser, Path(slug): Path<String>, JsonOrForm(body): JsonOrForm<ItemBody>) -> AppResult<Json<Value>> {
    let profilo = profilo_of(&viewer)?;
    let id = own_list(&state, profilo, &slug).await?;
    let kind = Kind::from_path(&body.tipo).ok_or_else(|| AppError::field("tipo", "Tipo non valido."))?;
    if body.presente && !title_exists(&state, kind, body.id).await? {
        return Err(AppError::NotFound);
    }
    cache::rate_limit(&state, &format!("liste-titoli:{profilo}"), 120, 60).await?;
    set_item(&state, id, kind, body.id, body.presente).await?;
    Ok(Json(json!({ "presente": body.presente })))
}
