//! Autenticazione compatibile con Django REST Framework: header `Authorization: Token <chiave>`,
//! chiavi nella tabella `authtoken_token`. Il risultato viene tenuto in Redis per 60 secondi.

use axum::{extract::FromRequestParts, http::request::Parts};
use redis::AsyncCommands;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::{error::AppError, state::AppState};

const AUTH_TTL_SECS: u64 = 60;

/// (id utente, username, staff, attivo, id profilo)
type TokenRow = (i32, String, bool, bool, Option<i32>);

/// Utente che fa la richiesta.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Viewer {
    pub user_id: i32,
    pub username: String,
    pub profilo_id: Option<i32>,
    pub is_staff: bool,
}

/// Utente opzionale: `None` per le richieste anonime o con un token non valido.
pub struct MaybeViewer(pub Option<Viewer>);

/// Utente obbligatorio: altrimenti 401.
pub struct RequireUser(pub Viewer);

/// Utente dello staff obbligatorio: altrimenti 401 o 403.
pub struct RequireStaff(pub Viewer);

pub fn token_from(parts: &Parts) -> Option<&str> {
    token_from_headers(&parts.headers)
}

pub fn token_from_headers(headers: &axum::http::HeaderMap) -> Option<&str> {
    let value = headers.get(axum::http::header::AUTHORIZATION)?.to_str().ok()?;
    let (scheme, key) = value.split_once(' ')?;
    (scheme.eq_ignore_ascii_case("token") && !key.trim().is_empty()).then(|| key.trim())
}

fn cache_key(token: &str) -> String {
    // In Redis non finisce la chiave in chiaro, solo la sua impronta
    format!("lc:auth:{}", hex::encode(Sha256::digest(token.as_bytes())))
}

/// Toglie dalla cache un token (logout, utente disattivato…).
pub async fn forget_token(state: &AppState, token: &str) {
    let mut redis = state.redis.clone();
    let _: Result<(), _> = redis.del(cache_key(token)).await;
}

async fn load_viewer(state: &AppState, key: &str) -> Result<Option<Viewer>, AppError> {
    let cache_key = cache_key(key);
    let mut redis = state.redis.clone();
    if let Ok(Some(cached)) = redis.get::<_, Option<String>>(&cache_key).await {
        if let Ok(viewer) = serde_json::from_str::<Option<Viewer>>(&cached) {
            return Ok(viewer);
        }
    }

    let row: Option<TokenRow> = sqlx::query_as(
        r#"SELECT u.id, u.username, u.is_staff, u.is_active, p.id
           FROM authtoken_token t
           JOIN auth_user u ON u.id = t.user_id
           LEFT JOIN core_profilo p ON p.user_id = u.id
           WHERE t.key = $1"#,
    )
    .bind(key)
    .fetch_optional(&state.pg)
    .await?;

    let viewer = row.and_then(|(user_id, username, is_staff, is_active, profilo_id)| {
        is_active.then_some(Viewer { user_id, username, profilo_id, is_staff })
    });
    if let Ok(json) = serde_json::to_string(&viewer) {
        let _: Result<(), _> = redis.set_ex(&cache_key, json, AUTH_TTL_SECS).await;
    }
    Ok(viewer)
}

impl FromRequestParts<AppState> for MaybeViewer {
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, state: &AppState) -> Result<Self, Self::Rejection> {
        match token_from(parts) {
            Some(key) => Ok(MaybeViewer(load_viewer(state, key).await?)),
            None => Ok(MaybeViewer(None)),
        }
    }
}

impl FromRequestParts<AppState> for RequireUser {
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, state: &AppState) -> Result<Self, Self::Rejection> {
        match MaybeViewer::from_request_parts(parts, state).await?.0 {
            Some(viewer) => Ok(RequireUser(viewer)),
            None => Err(AppError::Unauthorized),
        }
    }
}

impl FromRequestParts<AppState> for RequireStaff {
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, state: &AppState) -> Result<Self, Self::Rejection> {
        let RequireUser(viewer) = RequireUser::from_request_parts(parts, state).await?;
        if viewer.is_staff {
            Ok(RequireStaff(viewer))
        } else {
            Err(AppError::Forbidden)
        }
    }
}
