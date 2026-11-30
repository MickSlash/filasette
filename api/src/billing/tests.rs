//! Prove contro un PayPal finto (axum su 127.0.0.1, porta scelta dal sistema): token in cache,
//! creazione, conferma con controllo del `custom_id`, sospendi/riattiva/annulla, verifica della firma
//! dei webhook ed elaborazione idempotente degli eventi.

use std::{
    collections::{HashMap, HashSet},
    sync::{
        atomic::{AtomicUsize, Ordering},
        Arc, Mutex,
    },
};

use axum::{
    extract::{Path, State},
    http::{HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    routing::{get, post},
    Json, Router,
};
use base64::Engine;
use serde_json::{json, Value};

use super::{
    handlers::fetch_owned,
    model::{Action, Plan, Status},
    paypal::{PayPal, SignatureHeaders, Subscription},
    store::PlanIds,
    webhook::{process, EventStore, Outcome, WebhookEvent},
};
use crate::error::{AppError, AppResult};

const CLIENT_ID: &str = "client-di-prova";
const CLIENT_SECRET: &str = "segreto-di-prova";
const WEBHOOK_ID: &str = "WH-PROVA";
const GOOD_SIGNATURE: &str = "firma-buona";
const MONTHLY: &str = "P-MENSILE";
const YEARLY: &str = "P-ANNUALE";

// ---------- PayPal finto ----------

#[derive(Default)]
struct Mock {
    expires_in: u64,
    token_requests: AtomicUsize,
    valid_tokens: Mutex<HashSet<String>>,
    subscriptions: Mutex<HashMap<String, Value>>,
    created: AtomicUsize,
    last_create: Mutex<Option<(Value, bool)>>,
    last_verify: Mutex<Option<String>>,
    reads: AtomicUsize,
    /// Prossime letture che rispondono 500 (come la sandbox subito dopo una creazione)
    failing_reads: AtomicUsize,
    /// Prossime azioni che rispondono 500
    failing_actions: AtomicUsize,
    actions: AtomicUsize,
}

type Shared = Arc<Mock>;

fn authorized(mock: &Mock, headers: &HeaderMap) -> bool {
    let value = headers.get("authorization").and_then(|v| v.to_str().ok()).unwrap_or_default();
    value.strip_prefix("Bearer ").is_some_and(|token| mock.valid_tokens.lock().unwrap().contains(token))
}

fn paypal_error(status: StatusCode, name: &str, issue: &str) -> Response {
    (status, Json(json!({ "name": name, "debug_id": "dbg-prova", "details": [{ "issue": issue }] }))).into_response()
}

fn unauthorized() -> Response {
    (StatusCode::UNAUTHORIZED, Json(json!({ "error": "invalid_token" }))).into_response()
}

async fn token(State(mock): State<Shared>, headers: HeaderMap, body: String) -> Response {
    let n = mock.token_requests.fetch_add(1, Ordering::SeqCst) + 1;
    let expected = format!("Basic {}", base64::engine::general_purpose::STANDARD.encode(format!("{CLIENT_ID}:{CLIENT_SECRET}")));
    let auth = headers.get("authorization").and_then(|v| v.to_str().ok());
    if auth != Some(expected.as_str()) || body != "grant_type=client_credentials" {
        return (StatusCode::UNAUTHORIZED, Json(json!({ "error": "invalid_client" }))).into_response();
    }
    let value = format!("token-{n}");
    mock.valid_tokens.lock().unwrap().insert(value.clone());
    Json(json!({ "access_token": value, "token_type": "Bearer", "expires_in": mock.expires_in })).into_response()
}

async fn create_subscription(State(mock): State<Shared>, headers: HeaderMap, Json(body): Json<Value>) -> Response {
    if !authorized(&mock, &headers) {
        return unauthorized();
    }
    let n = mock.created.fetch_add(1, Ordering::SeqCst) + 1;
    let id = format!("I-MOCK{n}");
    let stored = json!({ "id": id, "status": "APPROVAL_PENDING", "plan_id": body["plan_id"], "custom_id": body["custom_id"] });
    mock.subscriptions.lock().unwrap().insert(id.clone(), stored);
    *mock.last_create.lock().unwrap() = Some((body, headers.contains_key("paypal-request-id")));
    let approve = format!("https://www.sandbox.paypal.com/webapps/billing/subscriptions?ba_token=BA-MOCK{n}");
    let links = json!([
        { "href": approve, "rel": "approve", "method": "GET" },
        { "href": format!("https://api-m.sandbox.paypal.com/v1/billing/subscriptions/{id}"), "rel": "self", "method": "GET" }
    ]);
    (StatusCode::CREATED, Json(json!({ "id": id, "status": "APPROVAL_PENDING", "links": links }))).into_response()
}

async fn get_subscription(State(mock): State<Shared>, headers: HeaderMap, Path(id): Path<String>) -> Response {
    if !authorized(&mock, &headers) {
        return unauthorized();
    }
    mock.reads.fetch_add(1, Ordering::SeqCst);
    if mock.failing_reads.load(Ordering::SeqCst) > 0 {
        mock.failing_reads.fetch_sub(1, Ordering::SeqCst);
        return paypal_error(StatusCode::INTERNAL_SERVER_ERROR, "INTERNAL_SERVER_ERROR", "INTERNAL_ERROR");
    }
    match mock.subscriptions.lock().unwrap().get(&id) {
        Some(sub) => Json(sub.clone()).into_response(),
        None => paypal_error(StatusCode::NOT_FOUND, "RESOURCE_NOT_FOUND", "INVALID_RESOURCE_ID"),
    }
}

async fn subscription_action(
    State(mock): State<Shared>,
    headers: HeaderMap,
    Path((id, action)): Path<(String, String)>,
    Json(body): Json<Value>,
) -> Response {
    if !authorized(&mock, &headers) {
        return unauthorized();
    }
    mock.actions.fetch_add(1, Ordering::SeqCst);
    if mock.failing_actions.load(Ordering::SeqCst) > 0 {
        mock.failing_actions.fetch_sub(1, Ordering::SeqCst);
        return paypal_error(StatusCode::INTERNAL_SERVER_ERROR, "INTERNAL_SERVER_ERROR", "INTERNAL_ERROR");
    }
    if !body["reason"].is_string() {
        return paypal_error(StatusCode::BAD_REQUEST, "INVALID_REQUEST", "MISSING_REQUIRED_PARAMETER");
    }
    let mut subs = mock.subscriptions.lock().unwrap();
    let Some(sub) = subs.get_mut(&id) else {
        return paypal_error(StatusCode::NOT_FOUND, "RESOURCE_NOT_FOUND", "INVALID_RESOURCE_ID");
    };
    let next = match (action.as_str(), sub["status"].as_str().unwrap_or_default()) {
        ("suspend", "ACTIVE") => "SUSPENDED",
        ("activate", "SUSPENDED") => "ACTIVE",
        ("cancel", "ACTIVE" | "SUSPENDED") => "CANCELLED",
        _ => return paypal_error(StatusCode::UNPROCESSABLE_ENTITY, "UNPROCESSABLE_ENTITY", "SUBSCRIPTION_STATUS_INVALID"),
    };
    sub["status"] = json!(next);
    StatusCode::NO_CONTENT.into_response()
}

async fn verify(State(mock): State<Shared>, headers: HeaderMap, body: String) -> Response {
    if !authorized(&mock, &headers) {
        return unauthorized();
    }
    let request: Value = serde_json::from_str(&body).unwrap();
    *mock.last_verify.lock().unwrap() = Some(body);
    let ok = request["webhook_id"] == WEBHOOK_ID && request["transmission_sig"] == GOOD_SIGNATURE;
    Json(json!({ "verification_status": if ok { "SUCCESS" } else { "FAILURE" } })).into_response()
}

/// Avvia il PayPal finto e restituisce un client che punta lì.
async fn start(expires_in: u64) -> (PayPal, Shared) {
    start_with_secret(expires_in, CLIENT_SECRET).await
}

async fn start_with_secret(expires_in: u64, secret: &str) -> (PayPal, Shared) {
    let mock = Arc::new(Mock { expires_in, ..Default::default() });
    let app = Router::new()
        .route("/v1/oauth2/token", post(token))
        .route("/v1/billing/subscriptions", post(create_subscription))
        .route("/v1/billing/subscriptions/{id}", get(get_subscription))
        .route("/v1/billing/subscriptions/{id}/{action}", post(subscription_action))
        .route("/v1/notifications/verify-webhook-signature", post(verify))
        .with_state(mock.clone());
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let base = format!("http://{}", listener.local_addr().unwrap());
    tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
    (PayPal::new(reqwest::Client::new(), &base, CLIENT_ID, secret), mock)
}

fn put(mock: &Mock, sub: Value) {
    let id = sub["id"].as_str().unwrap().to_string();
    mock.subscriptions.lock().unwrap().insert(id, sub);
}

fn status_of(mock: &Mock, id: &str) -> String {
    mock.subscriptions.lock().unwrap()[id]["status"].as_str().unwrap().to_string()
}

fn plans() -> PlanIds {
    PlanIds { monthly: Some(MONTHLY.into()), yearly: Some(YEARLY.into()) }
}

fn active(id: &str, user: i32, plan: &str) -> Value {
    json!({
        "id": id, "status": "ACTIVE", "plan_id": plan, "custom_id": user.to_string(),
        "billing_info": { "next_billing_time": "2026-12-27T10:00:00Z", "last_payment": { "time": "2026-11-27T10:00:00Z" }, "failed_payments_count": 0 }
    })
}

// ---------- Token ----------

#[tokio::test]
async fn token_tenuto_in_cache() {
    let (paypal, mock) = start(32_400).await;
    put(&mock, active("I-A", 1, MONTHLY));
    for _ in 0..3 {
        assert_eq!(paypal.get_subscription("I-A").await.unwrap().status, "ACTIVE");
    }
    assert_eq!(mock.token_requests.load(Ordering::SeqCst), 1);
    assert_eq!(mock.reads.load(Ordering::SeqCst), 3);
}

#[tokio::test]
async fn token_scaduto_rinnovato() {
    // Durata zero: ogni chiamata chiede un token nuovo
    let (paypal, mock) = start(0).await;
    put(&mock, active("I-A", 1, MONTHLY));
    paypal.get_subscription("I-A").await.unwrap();
    paypal.get_subscription("I-A").await.unwrap();
    assert_eq!(mock.token_requests.load(Ordering::SeqCst), 2);
}

#[tokio::test]
async fn token_rifiutato_si_riprova_una_volta() {
    let (paypal, mock) = start(32_400).await;
    put(&mock, active("I-A", 1, MONTHLY));
    paypal.get_subscription("I-A").await.unwrap();
    // PayPal revoca il token: 401, nuovo token, seconda prova riuscita
    mock.valid_tokens.lock().unwrap().clear();
    assert_eq!(paypal.get_subscription("I-A").await.unwrap().id, "I-A");
    assert_eq!(mock.token_requests.load(Ordering::SeqCst), 2);
}

#[tokio::test]
async fn letture_riprovate_dopo_un_500() {
    let (paypal, mock) = start(32_400).await;
    put(&mock, active("I-A", 1, MONTHLY));
    mock.failing_reads.store(2, Ordering::SeqCst);
    assert_eq!(paypal.get_subscription("I-A").await.unwrap().id, "I-A");
    assert_eq!(mock.reads.load(Ordering::SeqCst), 3);
    // Oltre i tentativi previsti l'errore arriva al chiamante
    mock.failing_reads.store(5, Ordering::SeqCst);
    assert_eq!(paypal.get_subscription("I-A").await.unwrap_err().status(), Some(500));
    assert_eq!(mock.reads.load(Ordering::SeqCst), 6);
}

#[tokio::test]
async fn azioni_non_ripetute_dopo_un_errore() {
    // Un'azione fallita non si ripete da sola (sospendere due volte darebbe 422)
    let (paypal, mock) = start(32_400).await;
    put(&mock, active("I-A", 1, MONTHLY));
    mock.failing_actions.store(1, Ordering::SeqCst);
    assert_eq!(paypal.subscription_action("I-A", Action::Suspend).await.unwrap_err().status(), Some(500));
    assert_eq!(mock.actions.load(Ordering::SeqCst), 1);
    assert_eq!(status_of(&mock, "I-A"), "ACTIVE");
}

#[tokio::test]
async fn credenziali_sbagliate() {
    let (paypal, mock) = start_with_secret(32_400, "segreto-sbagliato").await;
    put(&mock, active("I-A", 1, MONTHLY));
    let err = paypal.get_subscription("I-A").await.unwrap_err();
    assert_eq!(err.status(), Some(401));
    assert!(err.to_string().contains("invalid_client"), "{err}");
    assert!(!err.to_string().contains("segreto"), "il segreto non deve finire nei messaggi");
    assert!(!format!("{paypal:?}").contains("segreto"), "né nel Debug del client");
    assert_eq!(mock.reads.load(Ordering::SeqCst), 0);
}

// ---------- Creazione e conferma ----------

#[tokio::test]
async fn crea_abbonamento() {
    let (paypal, mock) = start(32_400).await;
    let created = paypal
        .create_subscription(MONTHLY, "42", "http://localhost:3000/premium/conferma", "http://localhost:3000/premium?annullato=1")
        .await
        .unwrap();
    assert_eq!(created.id, "I-MOCK1");
    assert_eq!(created.status, Status::ApprovalPending);
    assert!(created.approve_url.starts_with("https://www.sandbox.paypal.com/webapps/billing/subscriptions?ba_token="));

    let (body, request_id) = mock.last_create.lock().unwrap().clone().unwrap();
    assert!(request_id, "PayPal-Request-Id mancante");
    assert_eq!(body["plan_id"], MONTHLY);
    assert_eq!(body["custom_id"], "42");
    assert_eq!(body["application_context"]["return_url"], "http://localhost:3000/premium/conferma");
    assert_eq!(body["application_context"]["cancel_url"], "http://localhost:3000/premium?annullato=1");
    assert_eq!(body["application_context"]["shipping_preference"], "NO_SHIPPING");
}

#[tokio::test]
async fn conferma_controlla_il_proprietario() {
    let (paypal, mock) = start(32_400).await;
    put(&mock, active("I-MIO", 7, YEARLY));
    put(&mock, json!({ "id": "I-PENDING", "status": "APPROVAL_PENDING", "plan_id": MONTHLY, "custom_id": "7" }));
    put(&mock, active("I-ALTRO-PIANO", 7, "P-DI-UN-ALTRO-SITO"));
    put(&mock, json!({ "id": "I-SENZA-CUSTOM", "status": "ACTIVE", "plan_id": MONTHLY }));

    let (sub, plan) = fetch_owned(&paypal, "I-MIO", 7, &plans(), None).await.unwrap();
    assert_eq!((sub.id.as_str(), plan), ("I-MIO", Plan::Yearly));
    let (sub, plan) = fetch_owned(&paypal, "I-PENDING", 7, &plans(), None).await.unwrap();
    assert_eq!((sub.parsed_status(), plan), (Some(Status::ApprovalPending), Plan::Monthly));

    // custom_id di un altro utente, assente, abbonamento inesistente, piano non nostro → 404
    assert!(matches!(fetch_owned(&paypal, "I-MIO", 8, &plans(), None).await, Err(AppError::NotFound)));
    assert!(matches!(fetch_owned(&paypal, "I-SENZA-CUSTOM", 7, &plans(), None).await, Err(AppError::NotFound)));
    assert!(matches!(fetch_owned(&paypal, "I-NESSUNO", 7, &plans(), None).await, Err(AppError::NotFound)));
    assert!(matches!(fetch_owned(&paypal, "I-ALTRO-PIANO", 7, &plans(), None).await, Err(AppError::NotFound)));
    // ...ma se l'abbonamento è già salvato vale il piano salvato (es. piani ricreati da paypal-setup)
    let (_, plan) = fetch_owned(&paypal, "I-ALTRO-PIANO", 7, &plans(), Some(Plan::Monthly)).await.unwrap();
    assert_eq!(plan, Plan::Monthly);
}

#[tokio::test]
async fn paypal_irraggiungibile() {
    let paypal = PayPal::new(reqwest::Client::new(), "http://127.0.0.1:1", CLIENT_ID, CLIENT_SECRET);
    let err = paypal.get_subscription("I-A").await.unwrap_err();
    assert!(err.status().is_none() && !err.is_not_found());
    // La conferma risponde 503, non 404
    assert!(matches!(fetch_owned(&paypal, "I-A", 1, &plans(), None).await, Err(AppError::Unavailable(_))));
}

// ---------- Sospendi, riattiva, annulla ----------

#[tokio::test]
async fn sospendi_riattiva_annulla() {
    let (paypal, mock) = start(32_400).await;
    put(&mock, active("I-A", 1, MONTHLY));

    paypal.subscription_action("I-A", Action::Suspend).await.unwrap();
    assert_eq!(status_of(&mock, "I-A"), "SUSPENDED");
    let err = paypal.subscription_action("I-A", Action::Suspend).await.unwrap_err();
    assert!(err.is_unprocessable(), "{err}");
    assert!(err.to_string().contains("SUBSCRIPTION_STATUS_INVALID"));

    paypal.subscription_action("I-A", Action::Reactivate).await.unwrap();
    assert_eq!(status_of(&mock, "I-A"), "ACTIVE");

    paypal.subscription_action("I-A", Action::Cancel).await.unwrap();
    assert_eq!(status_of(&mock, "I-A"), "CANCELLED");
    assert!(paypal.subscription_action("I-A", Action::Reactivate).await.unwrap_err().is_unprocessable());
    assert!(paypal.subscription_action("I-NESSUNO", Action::Cancel).await.unwrap_err().is_not_found());
    // Id non validi non arrivano mai in un URL
    assert!(paypal.subscription_action("../../oauth2/token", Action::Cancel).await.is_err());
    assert_eq!(mock.subscriptions.lock().unwrap().len(), 1);
}

// ---------- Webhook ----------

fn signature(sig: &str) -> SignatureHeaders {
    SignatureHeaders {
        auth_algo: "SHA256withRSA".into(),
        cert_url: "https://api.sandbox.paypal.com/v1/notifications/certs/CERT-1".into(),
        transmission_id: "tx-1".into(),
        transmission_sig: sig.into(),
        transmission_time: "2026-11-27T10:00:00Z".into(),
    }
}

#[tokio::test]
async fn verifica_della_firma() {
    let (paypal, mock) = start(32_400).await;
    // Chiavi non in ordine alfabetico e spazi: l'evento deve arrivare a PayPal così com'è
    let raw = r#"{"id":"WH-1",  "event_type":"BILLING.SUBSCRIPTION.ACTIVATED","resource":{"status":"ACTIVE","id":"I-A"},"create_time":"2026-11-27T10:00:00Z"}"#;
    assert!(paypal.verify_webhook(&signature(GOOD_SIGNATURE), WEBHOOK_ID, raw).await.unwrap());
    let sent = mock.last_verify.lock().unwrap().clone().unwrap();
    assert!(sent.contains(raw), "evento modificato prima della verifica");

    assert!(!paypal.verify_webhook(&signature("firma-falsa"), WEBHOOK_ID, raw).await.unwrap());
    assert!(!paypal.verify_webhook(&signature(GOOD_SIGNATURE), "WH-DI-UN-ALTRO", raw).await.unwrap());
    assert!(paypal.verify_webhook(&signature(GOOD_SIGNATURE), WEBHOOK_ID, "non json").await.is_err());
}

/// Eventi e abbonamenti in memoria.
#[derive(Default)]
struct MemStore {
    ours: HashSet<String>,
    processed: Mutex<HashSet<String>>,
    applied: Mutex<Vec<(String, String)>>,
}

impl EventStore for MemStore {
    async fn is_processed(&self, event_id: &str) -> AppResult<bool> {
        Ok(self.processed.lock().unwrap().contains(event_id))
    }

    async fn mark_processed(&self, event_id: &str, _event_type: &str) -> AppResult<()> {
        self.processed.lock().unwrap().insert(event_id.to_string());
        Ok(())
    }

    async fn apply(&self, subscription: &Subscription) -> AppResult<bool> {
        if !self.ours.contains(&subscription.id) {
            return Ok(false);
        }
        self.applied.lock().unwrap().push((subscription.id.clone(), subscription.status.clone()));
        Ok(true)
    }
}

fn event(id: &str, event_type: &str, resource: Value) -> WebhookEvent {
    WebhookEvent { id: id.into(), event_type: event_type.into(), resource }
}

#[tokio::test]
async fn eventi_elaborati_una_volta_sola() {
    let (paypal, mock) = start(32_400).await;
    put(&mock, active("I-A", 1, MONTHLY));
    put(&mock, active("I-ALTRUI", 2, MONTHLY));
    let store = MemStore { ours: ["I-A".to_string()].into(), ..Default::default() };

    // Lo stato si rilegge da PayPal, non si prende dall'evento
    let activated = event("WH-1", "BILLING.SUBSCRIPTION.ACTIVATED", json!({ "id": "I-A", "status": "APPROVAL_PENDING" }));
    assert_eq!(process(&store, &paypal, &activated).await.unwrap(), Outcome::Updated);
    assert_eq!(process(&store, &paypal, &activated).await.unwrap(), Outcome::Duplicate);
    assert_eq!(store.applied.lock().unwrap().as_slice(), [("I-A".to_string(), "ACTIVE".to_string())]);

    // Pagamento riuscito: l'abbonamento è billing_agreement_id
    let sale = event("WH-2", "PAYMENT.SALE.COMPLETED", json!({ "id": "SALE-1", "billing_agreement_id": "I-A" }));
    assert_eq!(process(&store, &paypal, &sale).await.unwrap(), Outcome::Updated);

    // Annullato su PayPal
    mock.subscriptions.lock().unwrap().get_mut("I-A").unwrap()["status"] = json!("CANCELLED");
    let cancelled = event("WH-3", "BILLING.SUBSCRIPTION.CANCELLED", json!({ "id": "I-A" }));
    assert_eq!(process(&store, &paypal, &cancelled).await.unwrap(), Outcome::Updated);
    assert_eq!(store.applied.lock().unwrap().last().unwrap().1, "CANCELLED");

    // Abbonamenti non nostri o sconosciuti, eventi che non interessano: segnati e ignorati
    let foreign = event("WH-4", "BILLING.SUBSCRIPTION.SUSPENDED", json!({ "id": "I-ALTRUI" }));
    assert_eq!(process(&store, &paypal, &foreign).await.unwrap(), Outcome::NotOurs);
    let unknown = event("WH-5", "BILLING.SUBSCRIPTION.EXPIRED", json!({ "id": "I-NESSUNO" }));
    assert_eq!(process(&store, &paypal, &unknown).await.unwrap(), Outcome::NotOurs);
    let other = event("WH-6", "CHECKOUT.ORDER.APPROVED", json!({ "id": "ORDER-1" }));
    assert_eq!(process(&store, &paypal, &other).await.unwrap(), Outcome::Ignored);
    assert_eq!(process(&store, &paypal, &other).await.unwrap(), Outcome::Duplicate);

    assert_eq!(store.applied.lock().unwrap().len(), 3);
    assert_eq!(store.processed.lock().unwrap().len(), 6);
}

#[tokio::test]
async fn evento_non_segnato_se_paypal_non_risponde() {
    let paypal = PayPal::new(reqwest::Client::new(), "http://127.0.0.1:1", CLIENT_ID, CLIENT_SECRET);
    let store = MemStore { ours: ["I-A".to_string()].into(), ..Default::default() };
    let activated = event("WH-1", "BILLING.SUBSCRIPTION.ACTIVATED", json!({ "id": "I-A" }));
    assert!(matches!(process(&store, &paypal, &activated).await, Err(AppError::Unavailable(_))));
    // PayPal rimanderà l'evento: non deve risultare già elaborato
    assert!(store.processed.lock().unwrap().is_empty());
}
