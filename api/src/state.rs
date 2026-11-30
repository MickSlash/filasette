use std::{sync::Arc, time::Duration};

use anyhow::{Context, Result};
use redis::aio::ConnectionManager;
use sqlx::{postgres::PgPoolOptions, PgPool};

use crate::{billing::Billing, config::Config, metrics::Metrics};

/// Risorse condivise da tutte le richieste: configurazione, pool del database e Redis.
#[derive(Clone)]
pub struct AppState {
    pub cfg: Arc<Config>,
    pub pg: PgPool,
    pub redis: ConnectionManager,
    /// Client HTTP condiviso (Bunny Storage, push Expo…)
    pub http: reqwest::Client,
    /// Traffico e risorse del server (sezione statistiche dell'admin)
    pub metrics: Arc<Metrics>,
    /// Premium con PayPal (solo sandbox): `None` se non configurato
    pub billing: Option<Arc<Billing>>,
}

impl AppState {
    pub async fn connect(cfg: Config) -> Result<Self> {
        let pg = PgPoolOptions::new()
            .max_connections(20)
            .acquire_timeout(Duration::from_secs(5))
            .connect(&cfg.database_url)
            .await
            .context("connessione a PostgreSQL non riuscita")?;
        // Schema versionato (migrations/): si applica prima di tutto il resto
        sqlx::migrate!().run(&pg).await.context("migrazioni del database non riuscite")?;
        let client = redis::Client::open(cfg.redis_url.as_str()).context("REDIS_URL non valido")?;
        let redis = ConnectionManager::new(client).await.context("connessione a Redis non riuscita")?;
        let http = reqwest::Client::builder()
            .timeout(Duration::from_secs(30))
            .build()
            .context("client HTTP non creato")?;
        let billing = Billing::from_config(&cfg, http.clone()).map(Arc::new);
        Ok(Self { cfg: Arc::new(cfg), pg, redis, http, metrics: Arc::new(Metrics::default()), billing })
    }
}
