//! Database del Premium: id PayPal del catalogo, abbonamenti, eventi dei webhook già elaborati e la
//! copia del flag in `core_profilo.premium`.

use std::collections::HashMap;

use chrono::{DateTime, Utc};
use sqlx::PgPool;

use super::{
    model::{self, Plan, Status, StatusOut, Stored},
    paypal::Subscription,
};
use crate::error::{AppError, AppResult};

/// Chiave del prodotto PayPal in `lc_premium_catalog` (i piani usano `mensile` e `annuale`).
pub const PRODUCT_KEY: &str = "prodotto";
/// Eventi dei webhook ricordati (PayPal ritenta per qualche giorno al massimo).
const EVENTS_KEPT_DAYS: i32 = 90;

// ---------- Catalogo ----------

/// `chiave → id PayPal` salvati da `filasette paypal-setup`.
pub async fn catalog(pg: &PgPool) -> AppResult<HashMap<String, String>> {
    let rows: Vec<(String, String)> = sqlx::query_as("SELECT chiave, paypal_id FROM lc_premium_catalog").fetch_all(pg).await?;
    Ok(rows.into_iter().collect())
}

pub async fn save_catalog(pg: &PgPool, key: &str, paypal_id: &str) -> AppResult<()> {
    sqlx::query(
        "INSERT INTO lc_premium_catalog (chiave, paypal_id) VALUES ($1, $2)
         ON CONFLICT (chiave) DO UPDATE SET paypal_id = EXCLUDED.paypal_id, creato_il = now()",
    )
    .bind(key)
    .bind(paypal_id)
    .execute(pg)
    .await?;
    Ok(())
}

/// Id PayPal dei due piani.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct PlanIds {
    pub monthly: Option<String>,
    pub yearly: Option<String>,
}

impl PlanIds {
    /// `PAYPAL_PLAN_*_ID` se impostati, altrimenti quelli salvati da `paypal-setup`.
    pub fn merge(monthly_override: Option<&str>, yearly_override: Option<&str>, saved: &HashMap<String, String>) -> Self {
        let pick = |over: Option<&str>, plan: Plan| over.map(String::from).or_else(|| saved.get(plan.key()).cloned());
        Self { monthly: pick(monthly_override, Plan::Monthly), yearly: pick(yearly_override, Plan::Yearly) }
    }

    pub fn get(&self, plan: Plan) -> Option<&str> {
        match plan {
            Plan::Monthly => self.monthly.as_deref(),
            Plan::Yearly => self.yearly.as_deref(),
        }
    }

    /// Il nostro piano con questo id PayPal.
    pub fn plan_of(&self, paypal_plan_id: &str) -> Option<Plan> {
        Plan::ALL.into_iter().find(|p| self.get(*p) == Some(paypal_plan_id))
    }

    /// Ci sono tutti e due: si può vendere.
    pub fn complete(&self) -> bool {
        Plan::ALL.iter().all(|p| self.get(*p).is_some())
    }
}

// ---------- Abbonamenti ----------

type Row = (i32, String, String, String, Option<DateTime<Utc>>, Option<DateTime<Utc>>, DateTime<Utc>, DateTime<Utc>);
const COLUMNS: &str = "user_id, paypal_id, piano, stato, prossimo_rinnovo, attivo_fino_al, creato_il, aggiornato_il";

fn to_stored((user_id, paypal_id, piano, stato, next_billing, paid_until, created_at, updated_at): Row) -> Option<Stored> {
    Some(Stored {
        user_id,
        paypal_id,
        plan: Plan::from_key(&piano)?,
        status: Status::parse(&stato)?,
        next_billing,
        paid_until,
        created_at,
        updated_at,
    })
}

/// Tutti gli abbonamenti di un utente, dal più recente.
pub async fn subscriptions_of(pg: &PgPool, user_id: i32) -> AppResult<Vec<Stored>> {
    let rows: Vec<Row> =
        sqlx::query_as(&format!("SELECT {COLUMNS} FROM lc_premium_subscriptions WHERE user_id = $1 ORDER BY creato_il DESC, id DESC"))
            .bind(user_id)
            .fetch_all(pg)
            .await?;
    Ok(rows.into_iter().filter_map(to_stored).collect())
}

pub async fn by_paypal_id(pg: &PgPool, paypal_id: &str) -> AppResult<Option<Stored>> {
    let row: Option<Row> = sqlx::query_as(&format!("SELECT {COLUMNS} FROM lc_premium_subscriptions WHERE paypal_id = $1"))
        .bind(paypal_id)
        .fetch_optional(pg)
        .await?;
    Ok(row.and_then(to_stored))
}

/// Abbonamento appena creato su PayPal (o ritrovato dalla conferma se l'inserimento era mancato).
pub async fn insert_if_missing(pg: &PgPool, user_id: i32, paypal_id: &str, plan: Plan, status: Status) -> AppResult<()> {
    sqlx::query(
        "INSERT INTO lc_premium_subscriptions (user_id, paypal_id, piano, stato, sincronizzato_il)
         VALUES ($1, $2, $3, $4, now()) ON CONFLICT (paypal_id) DO NOTHING",
    )
    .bind(user_id)
    .bind(paypal_id)
    .bind(plan.key())
    .bind(status.as_str())
    .execute(pg)
    .await?;
    Ok(())
}

/// Salva lo stato letto da PayPal. `None` se l'abbonamento non è nostro (sconosciuto, o con un
/// `custom_id` diverso dall'utente salvato). Aggiorna anche la copia del flag Premium.
pub async fn apply(pg: &PgPool, plans: &PlanIds, sub: &Subscription) -> AppResult<Option<i32>> {
    let snapshot = sub
        .snapshot()
        .ok_or_else(|| AppError::Internal(anyhow::anyhow!("stato dell'abbonamento PayPal sconosciuto: {}", sub.status)))?;
    let mut tx = pg.begin().await?;
    type Locked = (i32, String, String, Option<DateTime<Utc>>, Option<DateTime<Utc>>);
    let row: Option<Locked> = sqlx::query_as(
        "SELECT user_id, piano, stato, prossimo_rinnovo, attivo_fino_al FROM lc_premium_subscriptions WHERE paypal_id = $1 FOR UPDATE",
    )
    .bind(&sub.id)
    .fetch_optional(&mut *tx)
    .await?;
    let Some((user_id, piano, stato, next_billing, paid_until)) = row else { return Ok(None) };
    if sub.custom_id.as_deref().map(str::trim).is_some_and(|c| c != user_id.to_string()) {
        tracing::warn!(abbonamento = %sub.id, "custom_id dell'abbonamento PayPal diverso dall'utente salvato: ignorato");
        return Ok(None);
    }
    let plan = sub
        .plan_id
        .as_deref()
        .and_then(|id| plans.plan_of(id))
        .or_else(|| Plan::from_key(&piano))
        .unwrap_or(Plan::Monthly);
    let dates = model::merge_dates(plan, &snapshot, paid_until);
    let changed = (stato.as_str(), piano.as_str(), next_billing, paid_until)
        != (snapshot.status.as_str(), plan.key(), dates.next_billing, dates.paid_until);
    sqlx::query(
        "UPDATE lc_premium_subscriptions
         SET stato = $2, piano = $3, prossimo_rinnovo = $4, attivo_fino_al = $5, sincronizzato_il = now(),
             aggiornato_il = CASE WHEN $6 THEN now() ELSE aggiornato_il END
         WHERE paypal_id = $1",
    )
    .bind(&sub.id)
    .bind(snapshot.status.as_str())
    .bind(plan.key())
    .bind(dates.next_billing)
    .bind(dates.paid_until)
    .bind(changed)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    if changed {
        tracing::info!(abbonamento = %sub.id, stato = snapshot.status.as_str(), "abbonamento Premium aggiornato");
    }
    refresh_mirror(pg, user_id).await?;
    Ok(Some(user_id))
}

/// Stato impostato senza rileggere PayPal (solo se la rilettura dopo un'azione riuscita non va).
pub async fn set_status(pg: &PgPool, paypal_id: &str, status: Status) -> AppResult<()> {
    let user: Option<(i32,)> = sqlx::query_as(
        "UPDATE lc_premium_subscriptions
         SET stato = $2, aggiornato_il = now(),
             prossimo_rinnovo = CASE WHEN $2 = 'ACTIVE' THEN prossimo_rinnovo ELSE NULL END
         WHERE paypal_id = $1 RETURNING user_id",
    )
    .bind(paypal_id)
    .bind(status.as_str())
    .fetch_optional(pg)
    .await?;
    if let Some((user_id,)) = user {
        refresh_mirror(pg, user_id).await?;
    }
    Ok(())
}

/// Abbonamenti che possono ancora cambiare su PayPal: li rilegge il job periodico. Quelli mai
/// approvati si lasciano perdere dopo due giorni.
pub async fn open_subscriptions(pg: &PgPool, limit: i64) -> AppResult<Vec<String>> {
    let rows: Vec<(String,)> = sqlx::query_as(
        "SELECT paypal_id FROM lc_premium_subscriptions
         WHERE stato IN ('APPROVED', 'ACTIVE', 'SUSPENDED')
            OR (stato = 'APPROVAL_PENDING' AND creato_il > now() - interval '2 days')
         ORDER BY sincronizzato_il NULLS FIRST LIMIT $1",
    )
    .bind(limit)
    .fetch_all(pg)
    .await?;
    Ok(rows.into_iter().map(|(id,)| id).collect())
}

/// Corpo di `GET /api/premium/abbonamento/`; `focus` = abbonamento da mostrare (conferma).
pub async fn status_out(pg: &PgPool, user_id: i32, focus: Option<&str>) -> AppResult<StatusOut> {
    let rows = subscriptions_of(pg, user_id).await?;
    Ok(StatusOut::build(&rows, focus, Utc::now()))
}

// ---------- Flag Premium ----------

fn premium_from(rows: &[(String, Option<DateTime<Utc>>)], now: DateTime<Utc>) -> bool {
    rows.iter().any(|(stato, until)| Status::parse(stato).is_some_and(|s| model::grants_premium(s, *until, now)))
}

/// L'utente è Premium adesso (regola in `model::grants_premium`).
pub async fn premium_of(pg: &PgPool, user_id: i32) -> AppResult<bool> {
    let rows: Vec<(String, Option<DateTime<Utc>>)> =
        sqlx::query_as("SELECT stato, attivo_fino_al FROM lc_premium_subscriptions WHERE user_id = $1")
            .bind(user_id)
            .fetch_all(pg)
            .await?;
    Ok(premium_from(&rows, Utc::now()))
}

/// Come `premium_of`, dall'id del profilo.
pub async fn premium_of_profilo(pg: &PgPool, profilo: i32) -> AppResult<bool> {
    let rows: Vec<(String, Option<DateTime<Utc>>)> = sqlx::query_as(
        "SELECT s.stato, s.attivo_fino_al FROM lc_premium_subscriptions s JOIN core_profilo p ON p.user_id = s.user_id WHERE p.id = $1",
    )
    .bind(profilo)
    .fetch_all(pg)
    .await?;
    Ok(premium_from(&rows, Utc::now()))
}

/// Allinea `core_profilo.premium` (la colonna di Django) a quello che dicono gli abbonamenti.
pub async fn refresh_mirror(pg: &PgPool, user_id: i32) -> AppResult<()> {
    let premium = premium_of(pg, user_id).await?;
    sqlx::query("UPDATE core_profilo SET premium = $2 WHERE user_id = $1 AND premium IS DISTINCT FROM $2")
        .bind(user_id)
        .bind(premium)
        .execute(pg)
        .await?;
    Ok(())
}

/// Come `refresh_mirror` per tutti (serve quando un periodo pagato finisce). Restituisce quanti
/// profili sono cambiati.
pub async fn refresh_all_mirrors(pg: &PgPool) -> AppResult<u64> {
    /// (utente, flag salvato, stato, fine del periodo pagato)
    type MirrorRow = (i32, bool, Option<String>, Option<DateTime<Utc>>);
    let rows: Vec<MirrorRow> = sqlx::query_as(
        "SELECT p.user_id, p.premium, s.stato, s.attivo_fino_al
         FROM core_profilo p LEFT JOIN lc_premium_subscriptions s ON s.user_id = p.user_id
         WHERE p.premium OR s.user_id IS NOT NULL",
    )
    .fetch_all(pg)
    .await?;
    let now = Utc::now();
    let mut users: HashMap<i32, (bool, bool)> = HashMap::new();
    for (user_id, mirror, stato, until) in rows {
        let grants = stato.as_deref().and_then(Status::parse).is_some_and(|s| model::grants_premium(s, until, now));
        let entry = users.entry(user_id).or_insert((mirror, false));
        entry.1 |= grants;
    }
    let mut changed = 0;
    for (user_id, (mirror, premium)) in users {
        if mirror != premium {
            changed += sqlx::query("UPDATE core_profilo SET premium = $2 WHERE user_id = $1")
                .bind(user_id)
                .bind(premium)
                .execute(pg)
                .await?
                .rows_affected();
        }
    }
    Ok(changed)
}

// ---------- Eventi dei webhook ----------

pub async fn event_processed(pg: &PgPool, event_id: &str) -> AppResult<bool> {
    let (seen,): (bool,) = sqlx::query_as("SELECT EXISTS(SELECT 1 FROM lc_premium_webhook_events WHERE event_id = $1)")
        .bind(event_id)
        .fetch_one(pg)
        .await?;
    Ok(seen)
}

pub async fn mark_event(pg: &PgPool, event_id: &str, event_type: &str) -> AppResult<()> {
    sqlx::query("INSERT INTO lc_premium_webhook_events (event_id, tipo) VALUES ($1, $2) ON CONFLICT (event_id) DO NOTHING")
        .bind(event_id)
        .bind(event_type)
        .execute(pg)
        .await?;
    Ok(())
}

pub async fn forget_old_events(pg: &PgPool) -> AppResult<u64> {
    Ok(sqlx::query("DELETE FROM lc_premium_webhook_events WHERE ricevuto_il < now() - make_interval(days => $1)")
        .bind(EVENTS_KEPT_DAYS)
        .execute(pg)
        .await?
        .rows_affected())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn id_dei_piani() {
        let saved: HashMap<String, String> =
            [("mensile".to_string(), "P-SAVED-M".to_string()), ("annuale".to_string(), "P-SAVED-Y".to_string())].into();
        let plans = PlanIds::merge(None, None, &saved);
        assert!(plans.complete());
        assert_eq!(plans.plan_of("P-SAVED-Y"), Some(Plan::Yearly));
        assert_eq!(plans.plan_of("P-OTHER"), None);

        let overridden = PlanIds::merge(Some("P-ENV-M"), None, &saved);
        assert_eq!(overridden.get(Plan::Monthly), Some("P-ENV-M"));
        assert_eq!(overridden.get(Plan::Yearly), Some("P-SAVED-Y"));

        let partial = PlanIds::merge(None, None, &[("mensile".to_string(), "P-M".to_string())].into());
        assert!(!partial.complete());
        assert!(!PlanIds::default().complete());
    }

    #[test]
    fn premium_dalle_righe() {
        let now = Utc::now();
        let day = chrono::Duration::days(1);
        assert!(premium_from(&[("ACTIVE".into(), None)], now));
        assert!(premium_from(&[("EXPIRED".into(), None), ("CANCELLED".into(), Some(now + day))], now));
        assert!(!premium_from(&[("CANCELLED".into(), Some(now - day)), ("APPROVAL_PENDING".into(), None)], now));
        assert!(!premium_from(&[], now));
        assert!(!premium_from(&[("SCONOSCIUTO".into(), Some(now + day))], now));
    }
}
