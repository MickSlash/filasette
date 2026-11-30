//! `POST /api/premium/webhook/`: eventi di PayPal.
//!
//! La firma si verifica con `verify-webhook-signature` (serve `PAYPAL_WEBHOOK_ID`), poi lo stesso
//! evento non si elabora due volte (id salvato in `lc_premium_webhook_events`). Lo stato non si prende
//! dall'evento ma si rilegge da PayPal: gli eventi possono arrivare in ordine diverso o in ritardo.
//! Se PayPal non risponde l'evento non viene segnato come elaborato e la risposta è 503, così PayPal
//! lo rimanda più tardi. Nei log finiscono solo id e tipo dell'evento, mai il corpo.

use axum::{body::Bytes, extract::State, http::HeaderMap, Json};
use serde::Deserialize;
use serde_json::{json, Value};
use sqlx::PgPool;

use super::{
    handlers::{not_available, paypal_failed},
    paypal::{self, PayPal, SignatureHeaders, Subscription},
    store::{self, PlanIds},
};
use crate::{
    error::{AppError, AppResult},
    state::AppState,
};

/// Eventi che aggiornano un abbonamento.
pub const SUBSCRIPTION_EVENTS: [&str; 6] = [
    "BILLING.SUBSCRIPTION.ACTIVATED",
    "BILLING.SUBSCRIPTION.UPDATED",
    "BILLING.SUBSCRIPTION.SUSPENDED",
    "BILLING.SUBSCRIPTION.CANCELLED",
    "BILLING.SUBSCRIPTION.EXPIRED",
    "BILLING.SUBSCRIPTION.PAYMENT.FAILED",
];
/// Pagamento di un ciclo riuscito: la risorsa è la vendita, l'abbonamento è `billing_agreement_id`.
pub const SALE_COMPLETED: &str = "PAYMENT.SALE.COMPLETED";

#[derive(Debug, Clone, Deserialize)]
pub struct WebhookEvent {
    pub id: String,
    pub event_type: String,
    #[serde(default)]
    pub resource: Value,
}

/// Abbonamento a cui si riferisce l'evento (`None` per gli eventi che non interessano).
pub fn subscription_id(event: &WebhookEvent) -> Option<&str> {
    let field = if SUBSCRIPTION_EVENTS.contains(&event.event_type.as_str()) {
        "id"
    } else if event.event_type == SALE_COMPLETED {
        "billing_agreement_id"
    } else {
        return None;
    };
    event.resource.get(field)?.as_str().map(str::trim).filter(|id| paypal::valid_id(id))
}

/// Dove si ricordano gli eventi e si salvano gli abbonamenti (Postgres; in memoria nei test).
pub(crate) trait EventStore {
    async fn is_processed(&self, event_id: &str) -> AppResult<bool>;
    async fn mark_processed(&self, event_id: &str, event_type: &str) -> AppResult<()>;
    /// Salva lo stato letto da PayPal; `false` se l'abbonamento non è nostro.
    async fn apply(&self, subscription: &Subscription) -> AppResult<bool>;
}

pub(crate) struct PgEvents<'a> {
    pub pg: &'a PgPool,
    pub plans: PlanIds,
}

impl EventStore for PgEvents<'_> {
    async fn is_processed(&self, event_id: &str) -> AppResult<bool> {
        store::event_processed(self.pg, event_id).await
    }

    async fn mark_processed(&self, event_id: &str, event_type: &str) -> AppResult<()> {
        store::mark_event(self.pg, event_id, event_type).await
    }

    async fn apply(&self, subscription: &Subscription) -> AppResult<bool> {
        Ok(store::apply(self.pg, &self.plans, subscription).await?.is_some())
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Outcome {
    /// Già elaborato in passato: niente da fare
    Duplicate,
    /// Tipo di evento che non interessa
    Ignored,
    /// Abbonamento sconosciuto (non creato da questa API)
    NotOurs,
    /// Abbonamento aggiornato
    Updated,
}

/// Elabora un evento con la firma già verificata.
pub(crate) async fn process<S: EventStore>(store: &S, paypal: &PayPal, event: &WebhookEvent) -> AppResult<Outcome> {
    if store.is_processed(&event.id).await? {
        return Ok(Outcome::Duplicate);
    }
    let outcome = match subscription_id(event) {
        None => Outcome::Ignored,
        Some(id) => match paypal.get_subscription(id).await {
            Ok(subscription) if store.apply(&subscription).await? => Outcome::Updated,
            Ok(_) => Outcome::NotOurs,
            Err(err) if err.is_not_found() => Outcome::NotOurs,
            // Non segnato come elaborato: PayPal lo rimanderà
            Err(err) => return Err(paypal_failed(err)),
        },
    };
    store.mark_processed(&event.id, &event.event_type).await?;
    Ok(outcome)
}

fn invalid_signature() -> AppError {
    AppError::BadRequest("Firma del webhook non valida.".into())
}

/// `POST /api/premium/webhook/` (chiamato da PayPal, senza autenticazione).
pub async fn receive(State(state): State<AppState>, headers: HeaderMap, body: Bytes) -> AppResult<Json<Value>> {
    let billing = state.billing.as_deref().ok_or_else(not_available)?;
    let Some(webhook_id) = billing.webhook_id.as_deref() else {
        return Err(AppError::Unavailable("Webhook PayPal non configurato.".into()));
    };
    let invalid_event = || AppError::BadRequest("Evento non valido.".into());
    let raw = std::str::from_utf8(&body).map_err(|_| invalid_event())?;
    let event: WebhookEvent = serde_json::from_str(raw).map_err(|_| invalid_event())?;
    if event.id.trim().is_empty() || event.id.len() > 128 || event.event_type.len() > 128 {
        return Err(invalid_event());
    }
    let signature = SignatureHeaders::from_headers(&headers).ok_or_else(invalid_signature)?;
    let verified = match billing.paypal.verify_webhook(&signature, webhook_id, raw).await {
        Ok(verified) => verified,
        // Richiesta di verifica rifiutata da PayPal (intestazioni o webhook id non validi)
        Err(err) if matches!(err.status(), Some(400 | 404 | 422)) => {
            tracing::warn!(error = %err, "verifica della firma del webhook rifiutata da PayPal");
            false
        }
        Err(err) => return Err(paypal_failed(err)),
    };
    if !verified {
        tracing::warn!(tipo = %event.event_type, "webhook PayPal con firma non valida");
        return Err(invalid_signature());
    }
    let events = PgEvents { pg: &state.pg, plans: billing.plan_ids(&state.pg).await? };
    let outcome = process(&events, &billing.paypal, &event).await?;
    tracing::info!(evento = %event.id, tipo = %event.event_type, esito = ?outcome, "webhook PayPal");
    let detail = if outcome == Outcome::Duplicate { "Evento già elaborato." } else { "Evento elaborato." };
    Ok(Json(json!({ "detail": detail })))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn event(event_type: &str, resource: Value) -> WebhookEvent {
        WebhookEvent { id: "WH-1".into(), event_type: event_type.into(), resource }
    }

    #[test]
    fn abbonamento_dell_evento() {
        for event_type in SUBSCRIPTION_EVENTS {
            let e = event(event_type, json!({ "id": "I-SUB1", "status": "ACTIVE", "billing_agreement_id": "I-WRONG" }));
            assert_eq!(subscription_id(&e), Some("I-SUB1"), "{event_type}");
        }
        let sale = event(SALE_COMPLETED, json!({ "id": "SALE-1", "billing_agreement_id": "I-SUB2" }));
        assert_eq!(subscription_id(&sale), Some("I-SUB2"));
        // Vendita senza abbonamento (pagamento singolo) o eventi che non interessano
        assert_eq!(subscription_id(&event(SALE_COMPLETED, json!({ "id": "SALE-2" }))), None);
        assert_eq!(subscription_id(&event("BILLING.SUBSCRIPTION.CREATED", json!({ "id": "I-SUB3" }))), None);
        assert_eq!(subscription_id(&event("PAYMENT.SALE.REFUNDED", json!({ "billing_agreement_id": "I-SUB4" }))), None);
        // Id che non si può mettere in un URL
        assert_eq!(subscription_id(&event("BILLING.SUBSCRIPTION.ACTIVATED", json!({ "id": "../token" }))), None);
        assert_eq!(subscription_id(&event("BILLING.SUBSCRIPTION.ACTIVATED", Value::Null)), None);
    }

    #[test]
    fn evento_letto_dal_corpo() {
        let raw = r#"{"id":"WH-9","event_type":"BILLING.SUBSCRIPTION.CANCELLED","resource":{"id":"I-SUB9"},"summary":"x"}"#;
        let parsed: WebhookEvent = serde_json::from_str(raw).unwrap();
        assert_eq!(parsed.id, "WH-9");
        assert_eq!(subscription_id(&parsed), Some("I-SUB9"));
    }
}
