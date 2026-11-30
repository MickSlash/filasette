//! Liste personali e rapporti tra utenti: "guarda dopo", stato di un titolo (preferito / da
//! guardare), amici (chi segui) e ricerca degli utenti. Bordi e temi del profilo.

use axum::{
    extract::{Path, Query, State},
    Json,
};
use serde::{Deserialize, Serialize};
use serde_json::json;

use crate::{
    auth::{RequireUser, Viewer},
    cache,
    catalog::kind::Kind,
    error::{AppError, AppResult},
    fmt,
    state::AppState,
    util::JsonOrForm,
};

/// Bordi dell'avatar che si possono scegliere: nessuno in questa edizione (quelli del vecchio sito
/// erano immagini di terzi). `bordo_profilo` vuoto = nessun bordo.
pub const BORDERS: [&str; 0] = [];

/// Tema dei profili nuovi, l'unico disponibile senza Premium.
pub const DEFAULT_THEME: &str = "DeathStar";

/// Temi del profilo (nomi salvati in `core_profilo.colore_tema`): i primi tre sono quelli di Django,
/// gli altri sono preset nuovi con colori ed effetto animato (definiti nel frontend).
pub const THEMES: [&str; 8] = ["DeathStar", "NightMidnight", "DefaultTheme", "Sakura", "Inferno", "Glaciale", "Neon", "Oro"];

/// `GET /api/profilo/opzioni/`: bordi e temi disponibili.
pub async fn options() -> Json<serde_json::Value> {
    Json(json!({ "bordi": BORDERS, "temi": THEMES }))
}

fn kind_from(segment: &str) -> AppResult<Kind> {
    Kind::from_path(segment).ok_or_else(|| AppError::field("media_type", "Tipo non valido: usa film, serietv o anime."))
}

// ---------- Guarda dopo e stato di un titolo ----------

/// `GET /api/my_profile/stato/{kind}/{id}/` → `{"preferito": bool, "guarda_dopo": bool}`
pub async fn status(
    State(state): State<AppState>,
    RequireUser(viewer): RequireUser,
    Path((segment, id)): Path<(String, i32)>,
) -> AppResult<Json<serde_json::Value>> {
    let kind = Kind::from_path(&segment).ok_or(AppError::NotFound)?;
    let profilo = viewer.profilo_id.ok_or(AppError::NotFound)?;
    let (fav_table, fav_fk) = kind.favorites_table();
    let (later_table, later_fk) = kind.watch_later_table();
    let (preferito, guarda_dopo): (bool, bool) = sqlx::query_as(&format!(
        "SELECT EXISTS(SELECT 1 FROM {fav_table} WHERE {fav_fk} = $1 AND profilo_id = $2),
                EXISTS(SELECT 1 FROM {later_table} WHERE {later_fk} = $1 AND profilo_id = $2)"
    ))
    .bind(id)
    .bind(profilo)
    .fetch_one(&state.pg)
    .await?;
    Ok(Json(json!({ "preferito": preferito, "guarda_dopo": guarda_dopo })))
}

#[derive(Debug, Deserialize)]
pub struct WatchLaterBody {
    media_type: String,
    media_id: i32,
    /// true = aggiungi, false = togli
    attivo: bool,
}

/// `POST /api/my_profile/guarda_dopo/` con `media_type`, `media_id`, `attivo`.
pub async fn watch_later(
    State(state): State<AppState>,
    RequireUser(viewer): RequireUser,
    JsonOrForm(body): JsonOrForm<WatchLaterBody>,
) -> AppResult<Json<serde_json::Value>> {
    let kind = kind_from(&body.media_type)?;
    let profilo = viewer.profilo_id.ok_or(AppError::NotFound)?;
    let (table, fk) = kind.watch_later_table();
    let sql = if body.attivo {
        format!(
            "INSERT INTO {table} ({fk}, profilo_id) SELECT m.id, $2 FROM {media} m
             WHERE m.id = $1 AND NOT m.bozza
               AND NOT EXISTS(SELECT 1 FROM {table} WHERE {fk} = $1 AND profilo_id = $2)",
            media = kind.table()
        )
    } else {
        format!("DELETE FROM {table} WHERE {fk} = $1 AND profilo_id = $2")
    };
    sqlx::query(&sql).bind(body.media_id).bind(profilo).execute(&state.pg).await?;
    Ok(Json(json!({ "guarda_dopo": body.attivo })))
}

// ---------- Amici ----------

/// Utente in forma ridotta (amici, ricerca).
#[derive(Debug, Serialize)]
pub struct UserCard {
    pub user: String,
    pub immagine_profilo: Option<String>,
    pub immagine_mini_profilo: Option<String>,
    pub bordo_profilo: Option<String>,
    pub biografia: Option<String>,
    pub is_staff: bool,
    /// Chi guarda lo segue già
    pub amico: bool,
}

pub type UserCardRow = (String, String, String, Option<String>, Option<String>, bool, bool);

pub fn user_card(media: &str, row: UserCardRow) -> UserCard {
    let (user, avatar, mini, bordo, bio, is_staff, amico) = row;
    UserCard {
        user,
        immagine_profilo: fmt::media_url(media, Some(&avatar)),
        immagine_mini_profilo: fmt::media_url(media, Some(&mini)),
        bordo_profilo: bordo.filter(|b| !b.trim().is_empty()),
        biografia: bio.filter(|b| !b.trim().is_empty()),
        is_staff,
        amico,
    }
}

/// Colonne di `UserCardRow`; `$1` = profilo di chi guarda (o -1).
pub const USER_CARD_COLUMNS: &str = "u.username, p.immagine_profilo, p.immagine_mini_profilo, p.bordo_profilo, p.biografia, u.is_staff,
     EXISTS(SELECT 1 FROM core_relazioneamici r WHERE r.mittente_id = $1 AND r.destinatario_id = p.id)";

#[derive(Debug, Deserialize)]
pub struct FriendBody {
    utente: String,
}

async fn target_profile(state: &AppState, viewer: &Viewer, username: &str) -> AppResult<(i32, i32)> {
    let me = viewer.profilo_id.ok_or(AppError::NotFound)?;
    let row: Option<(i32,)> = sqlx::query_as(
        "SELECT p.id FROM auth_user u JOIN core_profilo p ON p.user_id = u.id WHERE lower(u.username) = lower($1) AND u.is_active",
    )
    .bind(username.trim())
    .fetch_optional(&state.pg)
    .await?;
    let (other,) = row.ok_or(AppError::NotFound)?;
    if other == me {
        return Err(AppError::BadRequest("Non puoi aggiungere te stesso agli amici.".into()));
    }
    Ok((me, other))
}

/// `POST /api/amici/aggiungi/` con `utente`: segui un utente (come `RelazioneAmici` di Django).
pub async fn add_friend(
    State(state): State<AppState>,
    RequireUser(viewer): RequireUser,
    JsonOrForm(body): JsonOrForm<FriendBody>,
) -> AppResult<Json<serde_json::Value>> {
    let (me, other) = target_profile(&state, &viewer, &body.utente).await?;
    cache::rate_limit(&state, &format!("friend:{}", viewer.user_id), 60, 3600).await?;
    sqlx::query(
        "INSERT INTO core_relazioneamici (data_aggiunta, data_modifica, mittente_id, destinatario_id)
         SELECT now(), now(), $1, $2
         WHERE NOT EXISTS(SELECT 1 FROM core_relazioneamici WHERE mittente_id = $1 AND destinatario_id = $2)",
    )
    .bind(me)
    .bind(other)
    .execute(&state.pg)
    .await?;
    // Un'amicizia ricambiata conta per tutti e due
    super::badges::after_action(&state, Some(me)).await;
    super::badges::after_action(&state, Some(other)).await;
    Ok(Json(json!({ "amico": true })))
}

/// `POST /api/amici/rimuovi/` con `utente`.
pub async fn remove_friend(
    State(state): State<AppState>,
    RequireUser(viewer): RequireUser,
    JsonOrForm(body): JsonOrForm<FriendBody>,
) -> AppResult<Json<serde_json::Value>> {
    let (me, other) = target_profile(&state, &viewer, &body.utente).await?;
    sqlx::query("DELETE FROM core_relazioneamici WHERE mittente_id = $1 AND destinatario_id = $2")
        .bind(me)
        .bind(other)
        .execute(&state.pg)
        .await?;
    Ok(Json(json!({ "amico": false })))
}

#[derive(Debug, Deserialize)]
pub struct UserSearch {
    #[serde(default)]
    q: String,
}

/// `GET /api/utenti/?q=`: utenti da aggiungere agli amici (al massimo 30), escluso chi cerca.
pub async fn search_users(
    State(state): State<AppState>,
    RequireUser(viewer): RequireUser,
    Query(query): Query<UserSearch>,
) -> AppResult<Json<Vec<UserCard>>> {
    let me = viewer.profilo_id.unwrap_or(-1);
    let q = query.q.trim().chars().take(50).collect::<String>();
    let rows: Vec<UserCardRow> = sqlx::query_as(&format!(
        "SELECT {USER_CARD_COLUMNS}
         FROM auth_user u JOIN core_profilo p ON p.user_id = u.id
         WHERE u.is_active AND p.id <> $1 AND ($2 = '' OR strpos(lower(u.username), lower($2)) > 0)
         ORDER BY (lower(u.username) LIKE lower($2) || '%') DESC, u.last_login DESC NULLS LAST, u.id DESC
         LIMIT 30"
    ))
    .bind(me)
    .bind(&q)
    .fetch_all(&state.pg)
    .await?;
    let media = state.cfg.media_base_url.as_str();
    Ok(Json(rows.into_iter().map(|r| user_card(media, r)).collect()))
}
