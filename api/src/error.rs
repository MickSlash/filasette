use axum::{
    http::StatusCode,
    response::{IntoResponse, Response},
    Json,
};
use serde_json::{json, Value};

/// Errori delle API. Il corpo è `{"detail": "..."}` come in Django REST Framework,
/// oppure un oggetto con gli errori dei singoli campi (`Fields`).
#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("non trovato")]
    NotFound,
    #[error("pagina non valida")]
    InvalidPage,
    #[error("autenticazione richiesta")]
    Unauthorized,
    #[error("permesso negato")]
    Forbidden,
    /// Azione non consentita, con il motivo da mostrare all'utente (403)
    #[error("{0}")]
    Denied(String),
    #[error("troppe richieste")]
    TooManyRequests,
    /// L'azione non si può fare nello stato attuale, con il motivo da mostrare all'utente (409)
    #[error("{0}")]
    Conflict(String),
    /// Servizio esterno non configurato o che non risponde, con il motivo da mostrare (503)
    #[error("{0}")]
    Unavailable(String),
    #[error("{0}")]
    BadRequest(String),
    /// Errori di validazione per campo, es. `{"username": ["Già in uso."]}`
    #[error("dati non validi")]
    Fields(Value),
    #[error(transparent)]
    Internal(#[from] anyhow::Error),
}

impl AppError {
    pub fn field(name: &str, message: impl Into<String>) -> Self {
        Self::Fields(json!({ name: [message.into()] }))
    }
}

impl From<sqlx::Error> for AppError {
    fn from(err: sqlx::Error) -> Self {
        Self::Internal(err.into())
    }
}

impl From<redis::RedisError> for AppError {
    fn from(err: redis::RedisError) -> Self {
        Self::Internal(err.into())
    }
}

impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        let detail = |status: StatusCode, msg: &str| (status, Json(json!({ "detail": msg }))).into_response();
        match self {
            AppError::NotFound => detail(StatusCode::NOT_FOUND, "Non trovato."),
            AppError::InvalidPage => detail(StatusCode::NOT_FOUND, "Pagina non valida."),
            AppError::Unauthorized => detail(StatusCode::UNAUTHORIZED, "Le credenziali di autenticazione non sono state fornite."),
            AppError::Forbidden => detail(StatusCode::FORBIDDEN, "Non hai l'autorizzazione per eseguire questa azione."),
            AppError::Denied(msg) => detail(StatusCode::FORBIDDEN, &msg),
            AppError::TooManyRequests => detail(StatusCode::TOO_MANY_REQUESTS, "Troppi tentativi: riprova tra qualche minuto."),
            AppError::Conflict(msg) => detail(StatusCode::CONFLICT, &msg),
            AppError::Unavailable(msg) => detail(StatusCode::SERVICE_UNAVAILABLE, &msg),
            AppError::BadRequest(msg) => detail(StatusCode::BAD_REQUEST, &msg),
            AppError::Fields(errors) => (StatusCode::BAD_REQUEST, Json(errors)).into_response(),
            AppError::Internal(err) => {
                tracing::error!(error = ?err, "errore interno");
                detail(StatusCode::INTERNAL_SERVER_ERROR, "Errore interno del server.")
            }
        }
    }
}

pub type AppResult<T> = Result<T, AppError>;
