//! Premium: abbonamenti con PayPal Subscriptions, **solo in modalità Sandbox** (niente soldi veri).
//! Contratto HTTP in `docs/billing-api.md`.
//!
//! Perché solo sandbox: per i termini delle API di TMDB far pagare gli utenti di un'app che usa i dati
//! di TMDB è uso commerciale, che richiede un accordo scritto con TMDB. Per questo il billing si
//! accende solo con `PAYPAL_MODE=sandbox` e parla solo con `https://api-m.sandbox.paypal.com`.
//!
//! - `settings`: controllo della configurazione e URL di ritorno;
//! - `paypal`: client REST (token in cache, nessun segreto nei log);
//! - `model`: piani, stati, regola del Premium (logica pura);
//! - `store`: database; `handlers` e `webhook`: endpoint; `sync`: job periodico; `setup`: CLI.

mod handlers;
pub mod model;
pub mod paypal;
pub mod settings;
pub mod setup;
pub mod store;
pub mod sync;
mod webhook;

#[cfg(test)]
mod tests;

use sqlx::PgPool;

pub use handlers::routes;

use self::{
    paypal::PayPal,
    settings::{Disabled, SANDBOX_API},
    store::PlanIds,
};
use crate::{config::Config, error::AppResult};

/// Risposta 403 delle funzioni riservate (sfondo video animato, temi del profilo), per chiunque non
/// sia Premium (anche lo staff).
pub const PREMIUM_ONLY: &str = "Funzione riservata agli abbonati Premium.";

/// Billing attivo: client PayPal e configurazione già controllata.
#[derive(Debug)]
pub struct Billing {
    pub paypal: PayPal,
    pub webhook_id: Option<String>,
    plan_monthly_id: Option<String>,
    plan_yearly_id: Option<String>,
}

impl Billing {
    /// `None` (billing spento) se manca la configurazione o se `PAYPAL_MODE` non è `sandbox`.
    pub fn from_config(cfg: &Config, http: reqwest::Client) -> Option<Self> {
        match settings::resolve(&cfg.paypal) {
            Ok(resolved) => {
                if let Some(ignored) = &resolved.ignored_api_base {
                    tracing::warn!(valore = %ignored, "PAYPAL_API_BASE ignorato: si accetta solo un indirizzo locale (test); uso {SANDBOX_API}");
                }
                if resolved.webhook_id.is_none() {
                    tracing::info!("PAYPAL_WEBHOOK_ID assente: il webhook risponde 503, gli stati si aggiornano con la conferma e il job periodico");
                }
                tracing::info!(api = %resolved.api_base, "Premium attivo: PayPal in modalità sandbox");
                Some(Self {
                    paypal: PayPal::new(http, &resolved.api_base, &resolved.client_id, &resolved.client_secret),
                    webhook_id: resolved.webhook_id,
                    plan_monthly_id: resolved.plan_monthly_id,
                    plan_yearly_id: resolved.plan_yearly_id,
                })
            }
            Err(Disabled::NotConfigured) => {
                tracing::info!("Premium non disponibile: PAYPAL_CLIENT_ID e PAYPAL_CLIENT_SECRET non impostati");
                None
            }
            Err(Disabled::NotSandbox(mode)) => {
                tracing::error!(
                    modalita = %mode,
                    "Premium disattivato: PAYPAL_MODE deve essere \"sandbox\" (questa demo non usa mai PayPal live)"
                );
                None
            }
        }
    }

    /// Id dei piani: `PAYPAL_PLAN_*_ID` se impostati, altrimenti quelli salvati da `paypal-setup`.
    pub async fn plan_ids(&self, pg: &PgPool) -> AppResult<PlanIds> {
        let saved = store::catalog(pg).await?;
        Ok(PlanIds::merge(self.plan_monthly_id.as_deref(), self.plan_yearly_id.as_deref(), &saved))
    }
}

/// L'utente è Premium adesso (abbonamento attivo o periodo pagato non finito).
pub async fn premium_of(pg: &PgPool, user_id: i32) -> AppResult<bool> {
    store::premium_of(pg, user_id).await
}

/// Come `premium_of`, dall'id del profilo.
pub async fn premium_of_profilo(pg: &PgPool, profilo: i32) -> AppResult<bool> {
    store::premium_of_profilo(pg, profilo).await
}
