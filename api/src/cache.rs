use axum::{
    http::{header, HeaderValue},
    response::{IntoResponse, Response},
};
use redis::AsyncCommands;

use crate::{
    error::{AppError, AppResult},
    state::AppState,
};

/// Prefisso di tutte le chiavi della cache delle risposte: cambiandolo si invalida tutto.
const PREFIX: &str = "lc:v1:";
/// Contatore che fa parte di ogni chiave del catalogo: incrementarlo invalida tutte le risposte.
const CATALOG_GENERATION: &str = "lc:gen:catalog";

/// Risposta JSON già serializzata, con le intestazioni di cache per la CDN.
pub struct JsonBody {
    pub body: String,
    /// true = uguale per tutti (cacheable da Bunny), false = dipende dall'utente
    pub public: bool,
}

impl IntoResponse for JsonBody {
    fn into_response(self) -> Response {
        let cache_control = if self.public {
            "public, max-age=60, stale-while-revalidate=300"
        } else {
            "private, no-store"
        };
        (
            [
                (header::CONTENT_TYPE, HeaderValue::from_static("application/json")),
                (header::CACHE_CONTROL, HeaderValue::from_static(cache_control)),
            ],
            self.body,
        )
            .into_response()
    }
}

/// Chiave di cache per una risposta del catalogo, legata alla generazione corrente.
pub async fn catalog_key(state: &AppState, key: &str) -> String {
    let mut conn = state.redis.clone();
    let generation: u64 = conn.get::<_, Option<u64>>(CATALOG_GENERATION).await.ok().flatten().unwrap_or(0);
    format!("{PREFIX}g{generation}:{key}")
}

/// Da chiamare dopo ogni modifica al catalogo (admin): le risposte vecchie non vengono più lette
/// e scadono da sole con il loro TTL.
pub async fn invalidate_catalog(state: &AppState) {
    let mut conn = state.redis.clone();
    if let Err(err) = conn.incr::<_, _, u64>(CATALOG_GENERATION, 1).await {
        tracing::warn!(error = %err, "invalidazione della cache non riuscita");
    }
}

/// Legge una risposta dalla cache. Un errore di Redis non blocca la richiesta: si va al database.
pub async fn get(state: &AppState, key: &str) -> Option<String> {
    let mut conn = state.redis.clone();
    match conn.get::<_, Option<String>>(key).await {
        Ok(value) => value,
        Err(err) => {
            tracing::warn!(error = %err, "lettura dalla cache non riuscita");
            None
        }
    }
}

pub async fn set(state: &AppState, key: &str, body: &str) {
    let mut conn = state.redis.clone();
    let ttl = state.cfg.cache_ttl_secs;
    if let Err(err) = conn.set_ex::<_, _, ()>(key, body, ttl).await {
        tracing::warn!(error = %err, "scrittura nella cache non riuscita");
    }
}

/// Limite di frequenza: al massimo `max` azioni ogni `window_secs` secondi per `key`.
/// Se Redis non risponde l'azione viene lasciata passare.
pub async fn rate_limit(state: &AppState, key: &str, max: u64, window_secs: i64) -> AppResult<()> {
    let mut conn = state.redis.clone();
    let key = format!("lc:rate:{key}");
    let count: u64 = match conn.incr(&key, 1).await {
        Ok(n) => n,
        Err(err) => {
            tracing::warn!(error = %err, "limite di frequenza non controllato");
            return Ok(());
        }
    };
    if count == 1 {
        let _: Result<bool, _> = conn.expire(&key, window_secs).await;
    }
    if count > max {
        return Err(AppError::TooManyRequests);
    }
    Ok(())
}
