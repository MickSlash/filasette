//! Client REST di PayPal (solo le chiamate che servono al Premium).
//!
//! - token OAuth2 "client credentials" tenuto in memoria fino a poco prima della scadenza, rinnovato
//!   una volta sola se PayPal risponde 401;
//! - nei log non finiscono mai il segreto, i token né i corpi delle risposte: degli errori si tengono
//!   solo `name`, `issue` e `debug_id` di PayPal.

use std::time::{Duration, Instant};

use chrono::{DateTime, Utc};
use reqwest::{
    header::{ACCEPT, CONTENT_TYPE},
    Method, StatusCode,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, value::RawValue};
use tokio::sync::Mutex;

use super::{
    model::{Action, Plan, Snapshot, Status, CURRENCY},
    settings::SANDBOX_API,
};

const VERIFY_PATH: &str = "/v1/notifications/verify-webhook-signature";
/// Attese prima di riprovare una chiamata ripetibile dopo un errore temporaneo.
const RETRY_DELAYS: [Duration; 2] = [Duration::from_millis(400), Duration::from_millis(1200)];

/// Errori delle chiamate a PayPal.
#[derive(Debug, thiserror::Error)]
pub enum PayPalError {
    /// Rete, timeout, TLS (il messaggio di reqwest contiene l'URL, mai le credenziali)
    #[error("PayPal non raggiungibile: {0}")]
    Network(#[source] reqwest::Error),
    /// Risposta di errore di PayPal
    #[error("PayPal ha risposto {status} ({name}{suffix})", suffix = .issue.as_deref().map(|i| format!(", {i}")).unwrap_or_default())]
    Api { status: u16, name: String, issue: Option<String>, debug_id: Option<String> },
    /// Risposta che non si legge
    #[error("risposta di PayPal non valida: {0}")]
    Decode(String),
}

impl PayPalError {
    pub fn status(&self) -> Option<u16> {
        match self {
            PayPalError::Api { status, .. } => Some(*status),
            _ => None,
        }
    }

    pub fn is_not_found(&self) -> bool {
        self.status() == Some(404)
    }

    /// 422: l'azione non è possibile nello stato attuale (es. `SUBSCRIPTION_STATUS_INVALID`).
    pub fn is_unprocessable(&self) -> bool {
        self.status() == Some(422)
    }

    pub fn debug_id(&self) -> Option<&str> {
        match self {
            PayPalError::Api { debug_id, .. } => debug_id.as_deref(),
            _ => None,
        }
    }
}

struct CachedToken {
    value: String,
    refresh_at: Instant,
}

pub struct PayPal {
    http: reqwest::Client,
    base: String,
    client_id: String,
    client_secret: String,
    token: Mutex<Option<CachedToken>>,
}

impl std::fmt::Debug for PayPal {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("PayPal").field("base", &self.base).finish_non_exhaustive()
    }
}

/// Abbonamento come lo restituisce `GET /v1/billing/subscriptions/{id}` (solo i campi usati).
#[derive(Debug, Clone, Deserialize)]
pub struct Subscription {
    pub id: String,
    pub status: String,
    #[serde(default)]
    pub plan_id: Option<String>,
    #[serde(default)]
    pub custom_id: Option<String>,
    #[serde(default)]
    pub billing_info: Option<BillingInfo>,
    #[serde(default)]
    pub links: Vec<Link>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct BillingInfo {
    #[serde(default)]
    pub next_billing_time: Option<DateTime<Utc>>,
    #[serde(default)]
    pub last_payment: Option<LastPayment>,
    #[serde(default)]
    pub failed_payments_count: Option<i64>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct LastPayment {
    #[serde(default)]
    pub time: Option<DateTime<Utc>>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Link {
    pub href: String,
    pub rel: String,
}

impl Subscription {
    pub fn parsed_status(&self) -> Option<Status> {
        Status::parse(&self.status)
    }

    pub fn snapshot(&self) -> Option<Snapshot> {
        let info = self.billing_info.as_ref();
        Some(Snapshot {
            status: self.parsed_status()?,
            next_billing: info.and_then(|b| b.next_billing_time),
            last_payment: info.and_then(|b| b.last_payment.as_ref()).and_then(|p| p.time),
            failed_payments: info.and_then(|b| b.failed_payments_count).unwrap_or(0),
        })
    }
}

/// Abbonamento appena creato, in attesa dell'approvazione dell'utente.
#[derive(Debug, Clone, PartialEq)]
pub struct Created {
    pub id: String,
    pub status: Status,
    pub approve_url: String,
}

/// Piano di fatturazione (`GET /v1/billing/plans/{id}`).
#[derive(Debug, Clone, Deserialize)]
pub struct PlanInfo {
    pub id: String,
    pub status: String,
}

/// Intestazioni con cui PayPal firma un webhook.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SignatureHeaders {
    pub auth_algo: String,
    pub cert_url: String,
    pub transmission_id: String,
    pub transmission_sig: String,
    pub transmission_time: String,
}

impl SignatureHeaders {
    /// `None` se ne manca qualcuna (firma non valida senza chiedere a PayPal).
    pub fn from_headers(headers: &axum::http::HeaderMap) -> Option<Self> {
        let get = |name: &str| {
            headers.get(name).and_then(|v| v.to_str().ok()).map(str::trim).filter(|v| !v.is_empty()).map(String::from)
        };
        Some(Self {
            auth_algo: get("paypal-auth-algo")?,
            cert_url: get("paypal-cert-url")?,
            transmission_id: get("paypal-transmission-id")?,
            transmission_sig: get("paypal-transmission-sig")?,
            transmission_time: get("paypal-transmission-time")?,
        })
    }
}

/// Un id di PayPal da mettere in un URL: solo lettere, cifre, `-` e `_`.
pub fn valid_id(id: &str) -> bool {
    (3..=64).contains(&id.len()) && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

/// Link di approvazione di un abbonamento appena creato. Con la sandbox vera deve portare a
/// `www.sandbox.paypal.com`: un link verso PayPal "live" non si passa mai all'utente.
pub fn approve_link(links: &[Link], sandbox_only: bool) -> Option<String> {
    let href = links.iter().find(|l| l.rel == "approve")?.href.clone();
    if sandbox_only {
        let url = reqwest::Url::parse(&href).ok()?;
        let host = url.host_str()?;
        if url.scheme() != "https" || !(host == "sandbox.paypal.com" || host.ends_with(".sandbox.paypal.com")) {
            return None;
        }
    }
    Some(href)
}

#[derive(Deserialize)]
struct ErrorBody {
    #[serde(default)]
    name: Option<String>,
    /// Errori OAuth (`invalid_client`…)
    #[serde(default)]
    error: Option<String>,
    #[serde(default)]
    debug_id: Option<String>,
    #[serde(default)]
    details: Vec<ErrorDetail>,
}

#[derive(Deserialize)]
struct ErrorDetail {
    #[serde(default)]
    issue: Option<String>,
}

async fn api_error(response: reqwest::Response) -> PayPalError {
    let status = response.status().as_u16();
    let body: Option<ErrorBody> = response.json().await.ok();
    let (name, issue, debug_id) = match body {
        Some(b) => (b.name.or(b.error), b.details.into_iter().find_map(|d| d.issue), b.debug_id),
        None => (None, None, None),
    };
    PayPalError::Api { status, name: name.unwrap_or_else(|| "?".into()), issue, debug_id }
}

async fn decode<T: serde::de::DeserializeOwned>(response: reqwest::Response) -> Result<T, PayPalError> {
    response.json::<T>().await.map_err(|e| PayPalError::Decode(e.to_string()))
}

#[derive(Serialize)]
struct VerifyRequest<'a> {
    auth_algo: &'a str,
    cert_url: &'a str,
    transmission_id: &'a str,
    transmission_sig: &'a str,
    transmission_time: &'a str,
    webhook_id: &'a str,
    /// L'evento esattamente come è arrivato: PayPal lo confronta con la firma
    webhook_event: &'a RawValue,
}

impl PayPal {
    pub fn new(http: reqwest::Client, base: &str, client_id: &str, client_secret: &str) -> Self {
        Self {
            http,
            base: base.trim_end_matches('/').to_string(),
            client_id: client_id.to_string(),
            client_secret: client_secret.to_string(),
            token: Mutex::new(None),
        }
    }

    /// Parla con la sandbox vera (non con un server finto dei test).
    pub fn is_real_sandbox(&self) -> bool {
        self.base == SANDBOX_API
    }

    /// Token di accesso: quello in memoria finché non sta per scadere.
    async fn access_token(&self) -> Result<String, PayPalError> {
        let mut cached = self.token.lock().await;
        if let Some(token) = cached.as_ref().filter(|t| Instant::now() < t.refresh_at) {
            return Ok(token.value.clone());
        }
        let response = self
            .http
            .post(format!("{}/v1/oauth2/token", self.base))
            .basic_auth(&self.client_id, Some(&self.client_secret))
            .header(ACCEPT, "application/json")
            .header(CONTENT_TYPE, "application/x-www-form-urlencoded")
            .body("grant_type=client_credentials")
            .send()
            .await
            .map_err(PayPalError::Network)?;
        if !response.status().is_success() {
            return Err(api_error(response).await);
        }
        #[derive(Deserialize)]
        struct TokenBody {
            access_token: String,
            expires_in: u64,
        }
        let body: TokenBody = decode(response).await?;
        let lifetime = Duration::from_secs(body.expires_in);
        // Si rinnova un po' prima della scadenza (un decimo della durata, al massimo 5 minuti)
        let margin = (lifetime / 10).min(Duration::from_secs(300));
        *cached = Some(CachedToken { value: body.access_token.clone(), refresh_at: Instant::now() + lifetime - margin });
        Ok(body.access_token)
    }

    /// Dimentica il token se è ancora quello rifiutato da PayPal.
    async fn forget_token(&self, rejected: &str) {
        let mut cached = self.token.lock().await;
        if cached.as_ref().is_some_and(|t| t.value == rejected) {
            *cached = None;
        }
    }

    /// Chiamata autenticata. Con 401 si chiede un token nuovo e si riprova una volta. Le chiamate che
    /// si possono ripetere senza effetti doppi (letture, verifica dei webhook, creazioni con
    /// `PayPal-Request-Id`) si riprovano anche dopo un errore di rete o un 5xx: la sandbox ogni tanto
    /// risponde 500 subito dopo aver creato una risorsa.
    async fn call(&self, method: Method, path: &str, body: Option<String>, request_id: Option<&str>) -> Result<reqwest::Response, PayPalError> {
        let repeatable = method == Method::GET || request_id.is_some() || path == VERIFY_PATH;
        let mut token_renewed = false;
        let mut attempt = 0;
        loop {
            attempt += 1;
            let token = self.access_token().await?;
            let mut request = self
                .http
                .request(method.clone(), format!("{}{path}", self.base))
                .bearer_auth(&token)
                .header(ACCEPT, "application/json");
            if let Some(id) = request_id {
                request = request.header("PayPal-Request-Id", id);
            }
            if let Some(body) = &body {
                request = request.header(CONTENT_TYPE, "application/json").body(body.clone());
            }
            let result = match request.send().await {
                Ok(response) if response.status() == StatusCode::UNAUTHORIZED && !token_renewed => {
                    token_renewed = true;
                    self.forget_token(&token).await;
                    continue;
                }
                Ok(response) if response.status().is_success() => return Ok(response),
                Ok(response) => Err(api_error(response).await),
                Err(err) => Err(PayPalError::Network(err)),
            };
            let transient = matches!(&result, Err(PayPalError::Network(_))) || result.as_ref().err().and_then(PayPalError::status).is_some_and(|s| s >= 500);
            if repeatable && transient && attempt <= RETRY_DELAYS.len() {
                tokio::time::sleep(RETRY_DELAYS[attempt - 1]).await;
                continue;
            }
            return result;
        }
    }

    fn segment(id: &str) -> Result<&str, PayPalError> {
        if valid_id(id) {
            Ok(id)
        } else {
            Err(PayPalError::Decode("id PayPal non valido".into()))
        }
    }

    // ---------- Catalogo e piani (paypal-setup) ----------

    pub async fn create_product(&self, name: &str, description: &str) -> Result<String, PayPalError> {
        let body = json!({ "name": name, "description": description, "type": "DIGITAL" });
        let response = self.call(Method::POST, "/v1/catalogs/products", Some(body.to_string()), Some(&crate::util::uuid_v4())).await?;
        #[derive(Deserialize)]
        struct Out {
            id: String,
        }
        Ok(decode::<Out>(response).await?.id)
    }

    /// Il prodotto esiste (`Err` con 404 se no).
    pub async fn get_product(&self, id: &str) -> Result<(), PayPalError> {
        self.call(Method::GET, &format!("/v1/catalogs/products/{}", Self::segment(id)?), None, None).await?;
        Ok(())
    }

    pub async fn create_plan(&self, product_id: &str, plan: Plan) -> Result<String, PayPalError> {
        let body = json!({
            "product_id": product_id,
            "name": plan.name(),
            "description": format!("Filasette {} ({} {CURRENCY}, demo sandbox)", plan.name(), plan.price()),
            "status": "ACTIVE",
            "billing_cycles": [{
                "frequency": { "interval_unit": plan.interval(), "interval_count": 1 },
                "tenure_type": "REGULAR",
                "sequence": 1,
                "total_cycles": 0,
                "pricing_scheme": { "fixed_price": { "value": plan.price(), "currency_code": CURRENCY } }
            }],
            "payment_preferences": {
                "auto_bill_outstanding": true,
                "setup_fee_failure_action": "CONTINUE",
                "payment_failure_threshold": 3
            }
        });
        let response = self.call(Method::POST, "/v1/billing/plans", Some(body.to_string()), Some(&crate::util::uuid_v4())).await?;
        Ok(decode::<PlanInfo>(response).await?.id)
    }

    pub async fn get_plan(&self, id: &str) -> Result<PlanInfo, PayPalError> {
        let response = self.call(Method::GET, &format!("/v1/billing/plans/{}", Self::segment(id)?), None, None).await?;
        decode(response).await
    }

    pub async fn activate_plan(&self, id: &str) -> Result<(), PayPalError> {
        self.call(Method::POST, &format!("/v1/billing/plans/{}/activate", Self::segment(id)?), None, None).await?;
        Ok(())
    }

    // ---------- Abbonamenti ----------

    /// Crea l'abbonamento (`custom_id` = id dell'utente) e restituisce il link di approvazione.
    pub async fn create_subscription(&self, plan_id: &str, custom_id: &str, return_url: &str, cancel_url: &str) -> Result<Created, PayPalError> {
        let body = json!({
            "plan_id": plan_id,
            "custom_id": custom_id,
            "application_context": {
                "brand_name": "Filasette",
                "locale": "it-IT",
                "shipping_preference": "NO_SHIPPING",
                "user_action": "SUBSCRIBE_NOW",
                "payment_method": { "payer_selected": "PAYPAL", "payee_preferred": "IMMEDIATE_PAYMENT_REQUIRED" },
                "return_url": return_url,
                "cancel_url": cancel_url
            }
        });
        let response = self.call(Method::POST, "/v1/billing/subscriptions", Some(body.to_string()), Some(&crate::util::uuid_v4())).await?;
        let created: Subscription = decode(response).await?;
        if !valid_id(&created.id) {
            return Err(PayPalError::Decode("id dell'abbonamento non valido".into()));
        }
        let status = created.parsed_status().ok_or_else(|| PayPalError::Decode(format!("stato sconosciuto: {}", created.status)))?;
        let approve_url = approve_link(&created.links, self.is_real_sandbox())
            .ok_or_else(|| PayPalError::Decode("link di approvazione mancante o non della sandbox".into()))?;
        Ok(Created { id: created.id, status, approve_url })
    }

    pub async fn get_subscription(&self, id: &str) -> Result<Subscription, PayPalError> {
        let response = self.call(Method::GET, &format!("/v1/billing/subscriptions/{}", Self::segment(id)?), None, None).await?;
        decode(response).await
    }

    /// Sospende, riattiva o annulla (PayPal risponde 204, 422 se lo stato non lo permette).
    pub async fn subscription_action(&self, id: &str, action: Action) -> Result<(), PayPalError> {
        let path = format!("/v1/billing/subscriptions/{}/{}", Self::segment(id)?, action.paypal_path());
        let body = json!({ "reason": action.reason() });
        self.call(Method::POST, &path, Some(body.to_string()), None).await?;
        Ok(())
    }

    // ---------- Webhook ----------

    /// Verifica la firma di un webhook con `verify-webhook-signature`. `raw_event` è il corpo
    /// ricevuto, mandato a PayPal senza modifiche.
    pub async fn verify_webhook(&self, headers: &SignatureHeaders, webhook_id: &str, raw_event: &str) -> Result<bool, PayPalError> {
        let event: &RawValue = serde_json::from_str(raw_event).map_err(|e| PayPalError::Decode(e.to_string()))?;
        let request = VerifyRequest {
            auth_algo: &headers.auth_algo,
            cert_url: &headers.cert_url,
            transmission_id: &headers.transmission_id,
            transmission_sig: &headers.transmission_sig,
            transmission_time: &headers.transmission_time,
            webhook_id,
            webhook_event: event,
        };
        let body = serde_json::to_string(&request).map_err(|e| PayPalError::Decode(e.to_string()))?;
        let response = self.call(Method::POST, VERIFY_PATH, Some(body), None).await?;
        #[derive(Deserialize)]
        struct Out {
            verification_status: String,
        }
        Ok(decode::<Out>(response).await?.verification_status == "SUCCESS")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn link(rel: &str, href: &str) -> Link {
        Link { rel: rel.into(), href: href.into() }
    }

    #[test]
    fn id_sicuri_negli_url() {
        assert!(valid_id("I-BW452GLLEP1G"));
        assert!(valid_id("P-5ML4271244454362WXNWU5NQ"));
        assert!(!valid_id("../oauth2/token"));
        assert!(!valid_id("I-1?x=1"));
        assert!(!valid_id(""));
        assert!(!valid_id(&"A".repeat(65)));
    }

    #[test]
    fn link_di_approvazione_solo_sandbox() {
        let sandbox = "https://www.sandbox.paypal.com/webapps/billing/subscriptions?ba_token=BA-1";
        let links = vec![link("self", "https://api-m.sandbox.paypal.com/x"), link("approve", sandbox)];
        assert_eq!(approve_link(&links, true).as_deref(), Some(sandbox));
        let live = vec![link("approve", "https://www.paypal.com/webapps/billing/subscriptions?ba_token=BA-1")];
        assert_eq!(approve_link(&live, true), None);
        let fake = vec![link("approve", "https://sandbox.paypal.com.example.com/x")];
        assert_eq!(approve_link(&fake, true), None);
        // Server finto dei test: qualsiasi link
        let mock = vec![link("approve", "http://127.0.0.1:1/approve")];
        assert_eq!(approve_link(&mock, false).as_deref(), Some("http://127.0.0.1:1/approve"));
        assert_eq!(approve_link(&[], false), None);
    }

    #[test]
    fn intestazioni_della_firma() {
        let mut headers = axum::http::HeaderMap::new();
        for (name, value) in [
            ("PAYPAL-AUTH-ALGO", "SHA256withRSA"),
            ("PAYPAL-CERT-URL", "https://api.sandbox.paypal.com/v1/notifications/certs/CERT"),
            ("PAYPAL-TRANSMISSION-ID", "abc"),
            ("PAYPAL-TRANSMISSION-SIG", "sig"),
        ] {
            headers.insert(name, value.parse().unwrap());
        }
        assert_eq!(SignatureHeaders::from_headers(&headers), None);
        headers.insert("PAYPAL-TRANSMISSION-TIME", "2026-11-27T10:00:00Z".parse().unwrap());
        let parsed = SignatureHeaders::from_headers(&headers).unwrap();
        assert_eq!(parsed.transmission_sig, "sig");
    }

    #[test]
    fn abbonamento_letto_da_paypal() {
        let sub: Subscription = serde_json::from_value(json!({
            "id": "I-1", "status": "ACTIVE", "plan_id": "P-1", "custom_id": "7",
            "billing_info": {
                "next_billing_time": "2026-12-27T10:00:00Z",
                "last_payment": { "amount": { "currency_code": "EUR", "value": "1.70" }, "time": "2026-11-27T10:00:05Z" },
                "failed_payments_count": 0
            },
            "links": []
        }))
        .unwrap();
        let snap = sub.snapshot().unwrap();
        assert_eq!(snap.status, Status::Active);
        assert_eq!(snap.next_billing.map(super::super::model::iso).as_deref(), Some("2026-12-27T10:00:00Z"));
        assert_eq!(snap.last_payment.map(super::super::model::iso).as_deref(), Some("2026-11-27T10:00:05Z"));

        let pending: Subscription = serde_json::from_value(json!({ "id": "I-2", "status": "APPROVAL_PENDING" })).unwrap();
        let snap = pending.snapshot().unwrap();
        assert_eq!((snap.status, snap.next_billing, snap.failed_payments), (Status::ApprovalPending, None, 0));
        let odd: Subscription = serde_json::from_value(json!({ "id": "I-3", "status": "PAUSED" })).unwrap();
        assert!(odd.snapshot().is_none());
    }
}
