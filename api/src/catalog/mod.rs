//! Catalogo: liste e dettagli di film, anime e serie TV, compatibili con le API Django.

pub mod handlers;
pub mod kind;
pub mod model;
pub mod repo;
pub mod search;

use axum::{routing::get, Router};

use crate::state::AppState;

pub fn routes() -> Router<AppState> {
    Router::new()
        // Le rotte fisse vengono prima di quelle con parametri
        .route("/media_poster/", get(handlers::media_poster))
        .route("/media_filter/", get(handlers::media_filter))
        .route("/latest_comments/", get(handlers::latest_comments))
        .route("/anime_stats/", get(handlers::anime_stats))
        .route("/cerca/", get(search::search))
        .route("/{kind}/", get(handlers::list))
        .route("/{kind}/{slug}/", get(handlers::detail))
}
