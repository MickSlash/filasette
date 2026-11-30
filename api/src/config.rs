use std::path::PathBuf;

use anyhow::{bail, Context, Result};
use chrono_tz::Tz;

/// Dove finiscono i file caricati dall'admin.
#[derive(Debug, Clone)]
pub enum StorageConfig {
    /// Cartella locale, servita dall'API su `/media/` (sviluppo)
    Local { root: PathBuf },
    /// Bunny Storage (produzione): i file vengono serviti dalla pull zone collegata
    Bunny { zone: String, host: String, password: String },
}

/// Configurazione letta dalle variabili d'ambiente (vedi `.env.example`).
#[derive(Debug, Clone)]
pub struct Config {
    pub database_url: String,
    pub redis_url: String,
    pub bind: String,
    /// Base pubblica delle API, senza barra finale (es. `https://api.example.com/api`)
    pub public_api_base: String,
    /// Base pubblica dei file, con barra finale (es. `https://cdn.example.com/media/`)
    pub media_base_url: String,
    pub storage: StorageConfig,
    pub timezone: Tz,
    pub cache_ttl_secs: u64,
    /// Token v4 di TheMovieDB ("API Read Access Token") per l'import nell'admin
    pub tmdb_token: Option<String>,
    /// Chiave che il server del sito manda con le visite (`X-Stats-Key`); senza, si accettano da tutti
    pub stats_key: Option<String>,
    /// Cartella delle versioni ridotte delle immagini (`/api/img/`), ricreabile in qualsiasi momento
    pub thumb_cache_dir: PathBuf,
    /// Origine pubblica del sito web, senza barra finale (ritorno da PayPal)
    pub site_url: String,
    /// Variabili `PAYPAL_*` così come sono: le controlla `billing::settings`
    pub paypal: PayPalEnv,
}

/// Variabili `PAYPAL_*` lette dall'ambiente (vuote = assenti). Il `Debug` non mostra le credenziali.
#[derive(Clone, Default)]
pub struct PayPalEnv {
    pub mode: Option<String>,
    pub client_id: Option<String>,
    pub client_secret: Option<String>,
    pub webhook_id: Option<String>,
    pub plan_monthly_id: Option<String>,
    pub plan_yearly_id: Option<String>,
    pub api_base: Option<String>,
}

impl PayPalEnv {
    fn from_env() -> Self {
        Self {
            mode: optional("PAYPAL_MODE"),
            client_id: optional("PAYPAL_CLIENT_ID"),
            client_secret: optional("PAYPAL_CLIENT_SECRET"),
            webhook_id: optional("PAYPAL_WEBHOOK_ID"),
            plan_monthly_id: optional("PAYPAL_PLAN_MONTHLY_ID"),
            plan_yearly_id: optional("PAYPAL_PLAN_YEARLY_ID"),
            api_base: optional("PAYPAL_API_BASE"),
        }
    }
}

impl std::fmt::Debug for PayPalEnv {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let set = |v: &Option<String>| if v.is_some() { "<impostato>" } else { "<assente>" };
        f.debug_struct("PayPalEnv")
            .field("mode", &self.mode)
            .field("client_id", &set(&self.client_id))
            .field("client_secret", &set(&self.client_secret))
            .field("webhook_id", &set(&self.webhook_id))
            .field("plan_monthly_id", &self.plan_monthly_id)
            .field("plan_yearly_id", &self.plan_yearly_id)
            .field("api_base", &self.api_base)
            .finish()
    }
}

/// Variabile facoltativa: assente se vuota.
fn optional(name: &str) -> Option<String> {
    std::env::var(name).ok().map(|v| v.trim().to_string()).filter(|v| !v.is_empty())
}

fn var(name: &str) -> Result<String> {
    std::env::var(name).with_context(|| format!("variabile d'ambiente mancante: {name}"))
}

fn var_or(name: &str, default: &str) -> String {
    std::env::var(name).unwrap_or_else(|_| default.to_string())
}

fn with_slash(mut url: String) -> String {
    if !url.ends_with('/') {
        url.push('/');
    }
    url
}

impl Config {
    pub fn from_env() -> Result<Self> {
        let timezone: Tz = var_or("SITE_TIMEZONE", "Europe/Rome")
            .parse()
            .map_err(|e| anyhow::anyhow!("SITE_TIMEZONE non valida: {e}"))?;
        let storage = match var_or("STORAGE", "local").as_str() {
            "local" => StorageConfig::Local { root: PathBuf::from(var_or("MEDIA_ROOT", "./media")) },
            "bunny" => StorageConfig::Bunny {
                zone: var("BUNNY_STORAGE_ZONE")?,
                host: var_or("BUNNY_STORAGE_HOST", "storage.bunnycdn.com"),
                password: var("BUNNY_STORAGE_PASSWORD")?,
            },
            other => bail!("STORAGE non valido: {other} (usa local o bunny)"),
        };
        Ok(Self {
            database_url: var("DATABASE_URL")?,
            redis_url: var_or("REDIS_URL", "redis://localhost:6379/0"),
            bind: var_or("BIND", "0.0.0.0:8080"),
            public_api_base: var_or("PUBLIC_API_BASE", "http://localhost:8080/api").trim_end_matches('/').to_string(),
            media_base_url: with_slash(var_or("MEDIA_BASE_URL", "http://localhost:8080/media/")),
            storage,
            timezone,
            cache_ttl_secs: var_or("CACHE_TTL_SECS", "300").parse().context("CACHE_TTL_SECS non valido")?,
            tmdb_token: std::env::var("TMDB_API_TOKEN").ok().filter(|t| !t.trim().is_empty()),
            stats_key: std::env::var("STATS_KEY").ok().filter(|t| !t.trim().is_empty()),
            thumb_cache_dir: PathBuf::from(var_or("THUMB_CACHE_DIR", "./media-cache/img")),
            site_url: var_or("SITE_URL", "http://localhost:3000").trim().trim_end_matches('/').to_string(),
            paypal: PayPalEnv::from_env(),
        })
    }
}
