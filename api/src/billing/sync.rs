//! Job periodico: ogni 15 minuti rilegge da PayPal gli abbonamenti ancora aperti e riallinea il flag
//! Premium (un periodo pagato che finisce non manda nessun evento). In una demo locale i webhook non
//! arrivano (serve un URL HTTPS pubblico): con la conferma, è questo che tiene aggiornati gli stati.

use std::time::Duration;

use redis::AsyncCommands;
use tokio::time::MissedTickBehavior;

use super::store;
use crate::{error::AppResult, state::AppState};

pub const EVERY: Duration = Duration::from_secs(15 * 60);
/// Primo giro poco dopo l'avvio.
const FIRST_RUN_AFTER: Duration = Duration::from_secs(30);
/// Con più istanze dell'API il giro lo fa una sola.
const LOCK_KEY: &str = "lc:premium:sync";
const LOCK_SECS: u64 = 10 * 60;
/// Abbonamenti riletti al massimo per giro.
const BATCH: i64 = 500;

#[derive(Debug, Default, PartialEq, Eq)]
pub struct Report {
    pub checked: usize,
    pub failed: usize,
    pub mirrors: u64,
}

/// Avvia il job (solo se il billing è attivo).
pub fn spawn(state: AppState) {
    if state.billing.is_none() {
        return;
    }
    tokio::spawn(async move {
        tokio::time::sleep(FIRST_RUN_AFTER).await;
        let mut ticker = tokio::time::interval(EVERY);
        ticker.set_missed_tick_behavior(MissedTickBehavior::Delay);
        loop {
            ticker.tick().await;
            match run_once(&state).await {
                Ok(report) if report.checked + report.failed > 0 || report.mirrors > 0 => tracing::info!(
                    riletti = report.checked,
                    non_riusciti = report.failed,
                    flag_cambiati = report.mirrors,
                    "abbonamenti Premium sincronizzati"
                ),
                Ok(_) => {}
                Err(err) => tracing::warn!(error = %err, "sincronizzazione degli abbonamenti Premium non riuscita"),
            }
        }
    });
}

/// Un giro del job.
pub async fn run_once(state: &AppState) -> AppResult<Report> {
    let Some(billing) = state.billing.as_deref() else { return Ok(Report::default()) };
    let mut redis = state.redis.clone();
    let lock: Result<Option<String>, _> =
        redis::cmd("SET").arg(LOCK_KEY).arg(1).arg("NX").arg("EX").arg(LOCK_SECS).query_async(&mut redis).await;
    if matches!(lock, Ok(None)) {
        return Ok(Report::default());
    }
    let result = async {
        let plans = billing.plan_ids(&state.pg).await?;
        let mut report = Report::default();
        for id in store::open_subscriptions(&state.pg, BATCH).await? {
            match billing.paypal.get_subscription(&id).await {
                Ok(sub) => match store::apply(&state.pg, &plans, &sub).await {
                    Ok(_) => report.checked += 1,
                    Err(err) => {
                        report.failed += 1;
                        tracing::warn!(error = %err, "abbonamento riletto ma non salvato");
                    }
                },
                Err(err) => {
                    report.failed += 1;
                    tracing::warn!(error = %err, "abbonamento non riletto da PayPal");
                }
            }
        }
        report.mirrors = store::refresh_all_mirrors(&state.pg).await?;
        store::forget_old_events(&state.pg).await?;
        Ok(report)
    }
    .await;
    let _: Result<(), _> = redis.del(LOCK_KEY).await;
    result
}
