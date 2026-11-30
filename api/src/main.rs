mod accounts;
mod admin;
mod auth;
mod billing;
mod cache;
mod catalog;
mod community;
mod config;
mod error;
mod fmt;
mod media_cleanup;
mod metrics;
mod state;
mod storage;
mod streaming;
mod thumbs;
mod util;

use std::time::Duration;

use anyhow::{bail, Context};
use axum::{
    extract::State,
    http::{header, Method},
    routing::get,
    Json, Router,
};
use serde_json::json;
use tower_http::{
    compression::CompressionLayer,
    cors::{Any, CorsLayer},
    services::ServeDir,
    trace::TraceLayer,
};
use tracing_subscriber::EnvFilter;

use crate::{config::StorageConfig, error::AppResult, state::AppState};

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    dotenvy::dotenv().ok();
    tracing_subscriber::fmt()
        .with_env_filter(EnvFilter::try_from_default_env().unwrap_or_else(|_| "filasette=info,tower_http=info".into()))
        .init();

    let cfg = config::Config::from_env()?;
    let args: Vec<String> = std::env::args().skip(1).collect();
    match args.first().map(String::as_str).unwrap_or("serve") {
        "serve" => serve(AppState::connect(cfg).await?).await,
        "create-staff" => create_staff(AppState::connect(cfg).await?, &args[1..]).await,
        "pulisci-media" => media_cleanup::run(AppState::connect(cfg).await?, &args[1..]).await,
        "paypal-setup" => billing::setup::run(AppState::connect(cfg).await?).await,
        other => bail!(
            "comando sconosciuto: {other} (comandi: serve, create-staff <username> <email>, pulisci-media [--elimina] [--elenco] [--forza], paypal-setup)"
        ),
    }
}

pub fn app(state: AppState) -> Router {
    let cors = CorsLayer::new()
        .allow_origin(Any)
        .allow_methods([Method::GET, Method::POST, Method::PATCH, Method::DELETE, Method::OPTIONS])
        .allow_headers([header::AUTHORIZATION, header::CONTENT_TYPE])
        .max_age(Duration::from_secs(3600));

    let api = Router::new()
        .merge(accounts::routes())
        .merge(admin::routes())
        .merge(community::routes())
        .merge(catalog::routes())
        .merge(billing::routes())
        // Versioni ridotte delle immagini per le card (cache su disco)
        .route("/img/{width}/{*path}", get(thumbs::image));

    let mut router = Router::new().route("/health", get(health)).nest("/api", api);

    // Sviluppo: i file caricati vengono serviti dall'API
    if let StorageConfig::Local { root } = &state.cfg.storage {
        router = router.nest_service("/media", ServeDir::new(root));
    }

    router
        .layer(axum::middleware::from_fn_with_state(state.clone(), metrics::track))
        .with_state(state)
        .layer(CompressionLayer::new())
        .layer(cors)
        .layer(TraceLayer::new_for_http())
}

async fn serve(state: AppState) -> anyhow::Result<()> {
    // Tabelle di questo backend: dopo le migrazioni (in AppState::connect) si creano all'avvio se mancano
    community::news::ensure_schema(&state)
        .await
        .map_err(|e| anyhow::anyhow!("tabella degli avvisi non creata: {e}"))?;
    community::reports::ensure_schema(&state)
        .await
        .map_err(|e| anyhow::anyhow!("tabella delle segnalazioni non creata: {e}"))?;
    community::lists::ensure_schema(&state)
        .await
        .map_err(|e| anyhow::anyhow!("tabelle delle liste non create: {e}"))?;
    community::recap::ensure_schema(&state)
        .await
        .map_err(|e| anyhow::anyhow!("tabelle del riepilogo non create: {e}"))?;
    community::badges::ensure_schema(&state)
        .await
        .map_err(|e| anyhow::anyhow!("tabelle dei badge non create: {e}"))?;
    let bind = state.cfg.bind.clone();
    metrics::spawn_sampler(state.metrics.clone());
    // Premium: rilettura periodica degli abbonamenti aperti da PayPal
    billing::sync::spawn(state.clone());
    let listener = tokio::net::TcpListener::bind(&bind)
        .await
        .with_context(|| format!("impossibile mettersi in ascolto su {bind}"))?;
    tracing::info!("API in ascolto su http://{bind}");
    axum::serve(listener, app(state))
        .with_graceful_shutdown(shutdown_signal())
        .await?;
    Ok(())
}

/// `filasette create-staff <username> <email>`: crea un utente dello staff (accesso all'admin).
/// La password si legge dalla variabile d'ambiente `STAFF_PASSWORD`.
async fn create_staff(state: AppState, args: &[String]) -> anyhow::Result<()> {
    let [username, email] = args else {
        bail!("uso: filasette create-staff <username> <email>  (password in STAFF_PASSWORD)");
    };
    let password = std::env::var("STAFF_PASSWORD").context("imposta la password in STAFF_PASSWORD")?;
    if password.chars().count() < 8 {
        bail!("la password deve avere almeno 8 caratteri");
    }
    let hash = tokio::task::spawn_blocking(move || accounts::password::make(&password)).await?;
    let user_id = accounts::create_user(&state, username, &email.to_lowercase(), &hash, true)
        .await
        .map_err(|e| anyhow::anyhow!("{e}"))?;
    println!("Utente dello staff creato: {username} (id {user_id})");
    Ok(())
}

/// Controllo di salute: database e Redis raggiungibili.
async fn health(State(state): State<AppState>) -> AppResult<Json<serde_json::Value>> {
    sqlx::query("SELECT 1").execute(&state.pg).await?;
    let mut redis = state.redis.clone();
    redis::cmd("PING").query_async::<String>(&mut redis).await?;
    Ok(Json(json!({ "status": "ok" })))
}

/// Ctrl+C oppure, su Linux, SIGTERM (è il segnale con cui systemd ferma o riavvia il servizio).
async fn shutdown_signal() {
    let ctrl_c = async {
        let _ = tokio::signal::ctrl_c().await;
    };
    #[cfg(unix)]
    let terminate = async {
        match tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate()) {
            Ok(mut signal) => {
                signal.recv().await;
            }
            Err(_) => std::future::pending::<()>().await,
        }
    };
    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();
    tokio::select! {
        _ = ctrl_c => {}
        _ = terminate => {}
    }
    tracing::info!("arresto in corso…");
}
