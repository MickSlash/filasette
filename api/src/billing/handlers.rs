//! Endpoint del Premium (`/api/premium/...`), come in docs/billing-api.md.

use axum::{
    extract::State,
    http::StatusCode,
    routing::{get, post},
    Json, Router,
};
use chrono::Utc;
use serde::Deserialize;
use serde_json::{json, Value};

use super::{
    model::{self, Action, Plan, Status, StatusOut, CURRENCY},
    paypal::{self, PayPal, PayPalError, Subscription},
    settings::{self, Return},
    store::{self, PlanIds},
    webhook, Billing,
};
use crate::{
    auth::{RequireUser, Viewer},
    cache,
    error::{AppError, AppResult},
    state::AppState,
    util::JsonOrForm,
};

const BENEFITS: [&str; 3] = ["Sfondo video animato del profilo", "Temi del profilo", "Badge Premium sul profilo"];
/// Abbonamenti creati per utente ogni ora (ognuno è una chiamata a PayPal).
const CREATES_PER_HOUR: u64 = 10;
/// Conferme e azioni per utente ogni ora.
const CALLS_PER_HOUR: u64 = 60;

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/premium/piani/", get(plans))
        .route("/premium/abbonamento/", get(status).post(create))
        .route("/premium/abbonamento/conferma/", post(confirm))
        .route("/premium/abbonamento/sospendi/", post(suspend))
        .route("/premium/abbonamento/riattiva/", post(reactivate))
        .route("/premium/abbonamento/annulla/", post(cancel))
        .route("/premium/webhook/", post(webhook::receive))
}

pub(super) fn not_available() -> AppError {
    AppError::Unavailable("Il Premium non è disponibile al momento.".into())
}

/// Errore di PayPal: all'utente un messaggio generico, nei log solo nome, issue e debug_id.
pub(super) fn paypal_failed(err: PayPalError) -> AppError {
    tracing::warn!(error = %err, debug_id = err.debug_id().unwrap_or("-"), "chiamata a PayPal non riuscita");
    AppError::Unavailable("PayPal non risponde: riprova tra qualche minuto.".into())
}

fn billing(state: &AppState) -> AppResult<&Billing> {
    state.billing.as_deref().ok_or_else(not_available)
}

/// `GET /api/premium/piani/` (pubblico).
async fn plans(State(state): State<AppState>) -> AppResult<Json<Value>> {
    let disponibile = match state.billing.as_deref() {
        Some(billing) => billing.plan_ids(&state.pg).await?.complete(),
        None => false,
    };
    let piani: Vec<Value> = Plan::ALL
        .iter()
        .map(|p| json!({ "id": p.key(), "nome": p.name(), "prezzo": p.price(), "valuta": CURRENCY, "intervallo": p.interval() }))
        .collect();
    Ok(Json(json!({ "disponibile": disponibile, "modalita": "sandbox", "piani": piani, "vantaggi": BENEFITS })))
}

/// `GET /api/premium/abbonamento/`
async fn status(State(state): State<AppState>, RequireUser(viewer): RequireUser) -> AppResult<Json<StatusOut>> {
    Ok(Json(store::status_out(&state.pg, viewer.user_id, None).await?))
}

/// Rilegge un abbonamento da PayPal e lo salva; se PayPal non risponde resta lo stato salvato.
async fn refresh(state: &AppState, billing: &Billing, plans: &PlanIds, paypal_id: &str) {
    match billing.paypal.get_subscription(paypal_id).await {
        Ok(sub) => {
            if let Err(err) = store::apply(&state.pg, plans, &sub).await {
                tracing::warn!(error = %err, "abbonamento riletto ma non salvato");
            }
        }
        Err(err) => tracing::warn!(error = %err, "abbonamento non riletto da PayPal"),
    }
}

#[derive(Debug, Deserialize)]
struct CreateBody {
    piano: Option<String>,
    ritorno: Option<String>,
}

/// `POST /api/premium/abbonamento/` con `piano` (`mensile`/`annuale`) e `ritorno` (`web`/`app`):
/// crea l'abbonamento su PayPal e restituisce il link dove l'utente lo approva.
async fn create(
    State(state): State<AppState>,
    RequireUser(viewer): RequireUser,
    JsonOrForm(body): JsonOrForm<CreateBody>,
) -> AppResult<(StatusCode, Json<Value>)> {
    let billing = billing(&state)?;
    let plan = body.piano.as_deref().map(str::trim).and_then(Plan::from_key);
    let target = Return::parse(body.ritorno.as_deref());
    let mut errors = serde_json::Map::new();
    if plan.is_none() {
        errors.insert("piano".into(), json!(["Scegli un piano: mensile o annuale."]));
    }
    if target.is_none() {
        errors.insert("ritorno".into(), json!(["Valore non valido: usa web o app."]));
    }
    let (Some(plan), Some(target)) = (plan, target) else { return Err(AppError::Fields(Value::Object(errors))) };
    let plans = billing.plan_ids(&state.pg).await?;
    let plan_id = plans.get(plan).ok_or_else(not_available)?.to_string();

    // Un abbonamento attivo (o sospeso, o in attivazione) blocca quello nuovo: prima si rilegge da
    // PayPal, così un webhook perso non blocca l'utente
    let rows = store::subscriptions_of(&state.pg, viewer.user_id).await?;
    let blocking: Vec<String> =
        rows.iter().filter(|s| model::blocks_new_subscription(s.status).is_some()).map(|s| s.paypal_id.clone()).collect();
    if !blocking.is_empty() {
        for id in &blocking {
            refresh(&state, billing, &plans, id).await;
        }
        let rows = store::subscriptions_of(&state.pg, viewer.user_id).await?;
        if let Some(message) = model::current(&rows, Utc::now()).and_then(|s| model::blocks_new_subscription(s.status)) {
            return Err(AppError::Conflict(message.into()));
        }
    }
    cache::rate_limit(&state, &format!("premium-crea:{}", viewer.user_id), CREATES_PER_HOUR, 3600).await?;

    let (return_url, cancel_url) = settings::return_urls(target, &state.cfg.site_url);
    let created = billing
        .paypal
        .create_subscription(&plan_id, &viewer.user_id.to_string(), &return_url, &cancel_url)
        .await
        .map_err(paypal_failed)?;
    store::insert_if_missing(&state.pg, viewer.user_id, &created.id, plan, created.status).await?;
    tracing::info!(utente = %viewer.username, piano = plan.key(), "abbonamento Premium creato, in attesa di approvazione");
    Ok((StatusCode::CREATED, Json(json!({ "subscription_id": created.id, "approva_url": created.approve_url }))))
}

/// Legge l'abbonamento da PayPal e controlla che sia dell'utente (`custom_id`) e di un nostro piano.
/// `known_plan`: piano salvato, se l'abbonamento è già nel database. Altrimenti 404.
pub(super) async fn fetch_owned(
    paypal: &PayPal,
    id: &str,
    user_id: i32,
    plans: &PlanIds,
    known_plan: Option<Plan>,
) -> AppResult<(Subscription, Plan)> {
    let sub = paypal.get_subscription(id).await.map_err(|err| match err.status() {
        Some(400 | 403 | 404) => AppError::NotFound,
        _ => paypal_failed(err),
    })?;
    let owner = user_id.to_string();
    if sub.id != id || sub.custom_id.as_deref().map(str::trim) != Some(owner.as_str()) {
        return Err(AppError::NotFound);
    }
    let plan = sub.plan_id.as_deref().and_then(|p| plans.plan_of(p)).or(known_plan).ok_or(AppError::NotFound)?;
    if sub.parsed_status().is_none() {
        return Err(AppError::Internal(anyhow::anyhow!("stato dell'abbonamento PayPal sconosciuto: {}", sub.status)));
    }
    Ok((sub, plan))
}

#[derive(Debug, Deserialize)]
struct ConfirmBody {
    subscription_id: Option<String>,
}

/// `POST /api/premium/abbonamento/conferma/` con `subscription_id`: dopo il ritorno da PayPal.
async fn confirm(
    State(state): State<AppState>,
    RequireUser(viewer): RequireUser,
    JsonOrForm(body): JsonOrForm<ConfirmBody>,
) -> AppResult<Json<StatusOut>> {
    let id = body.subscription_id.as_deref().map(str::trim).unwrap_or_default().to_string();
    if id.is_empty() {
        return Err(AppError::field("subscription_id", "Indica l'abbonamento da confermare."));
    }
    let billing = billing(&state)?;
    if !paypal::valid_id(&id) {
        return Err(AppError::NotFound);
    }
    let local = store::by_paypal_id(&state.pg, &id).await?;
    if local.as_ref().is_some_and(|s| s.user_id != viewer.user_id) {
        return Err(AppError::NotFound);
    }
    cache::rate_limit(&state, &format!("premium-azioni:{}", viewer.user_id), CALLS_PER_HOUR, 3600).await?;
    let plans = billing.plan_ids(&state.pg).await?;
    let (sub, plan) = fetch_owned(&billing.paypal, &id, viewer.user_id, &plans, local.as_ref().map(|s| s.plan)).await?;
    let status = sub.parsed_status().unwrap_or(Status::ApprovalPending);
    store::insert_if_missing(&state.pg, viewer.user_id, &sub.id, plan, status).await?;
    store::apply(&state.pg, &plans, &sub).await?;
    Ok(Json(store::status_out(&state.pg, viewer.user_id, Some(&id)).await?))
}

/// Sospende, riattiva o annulla l'abbonamento attuale dell'utente.
async fn act(state: &AppState, viewer: &Viewer, action: Action) -> AppResult<Json<StatusOut>> {
    let billing = billing(state)?;
    let rows = store::subscriptions_of(&state.pg, viewer.user_id).await?;
    let Some(current) = model::current(&rows, Utc::now()) else {
        return Err(AppError::Conflict("Non hai un abbonamento Premium.".into()));
    };
    // Annullato o scaduto non cambia più: inutile chiedere a PayPal
    if !action.allowed_from(current.status) && current.status.is_final() {
        return Err(AppError::Conflict(action.conflict_message().into()));
    }
    cache::rate_limit(state, &format!("premium-azioni:{}", viewer.user_id), CALLS_PER_HOUR, 3600).await?;
    let paypal_id = current.paypal_id.clone();
    let plans = billing.plan_ids(&state.pg).await?;

    // Si decide sullo stato di PayPal, non su quello salvato (un webhook può essersi perso)
    let sub = billing.paypal.get_subscription(&paypal_id).await.map_err(paypal_failed)?;
    store::apply(&state.pg, &plans, &sub).await?;
    let status = sub.parsed_status().unwrap_or(current.status);
    if !action.allowed_from(status) {
        return Err(AppError::Conflict(action.conflict_message().into()));
    }
    match billing.paypal.subscription_action(&paypal_id, action).await {
        Ok(()) => {}
        Err(err) if err.is_unprocessable() => {
            tracing::info!(error = %err, "azione sull'abbonamento rifiutata da PayPal");
            refresh(state, billing, &plans, &paypal_id).await;
            return Err(AppError::Conflict(action.conflict_message().into()));
        }
        Err(err) => return Err(paypal_failed(err)),
    }
    tracing::info!(utente = %viewer.username, azione = action.paypal_path(), "abbonamento Premium modificato");

    // Date aggiornate da PayPal; lo stato è comunque quello dell'azione appena riuscita
    match billing.paypal.get_subscription(&paypal_id).await {
        Ok(sub) => {
            store::apply(&state.pg, &plans, &sub).await?;
            if sub.parsed_status() != Some(action.expected()) {
                store::set_status(&state.pg, &paypal_id, action.expected()).await?;
            }
        }
        Err(err) => {
            tracing::warn!(error = %err, "abbonamento non riletto dopo l'azione");
            store::set_status(&state.pg, &paypal_id, action.expected()).await?;
        }
    }
    Ok(Json(store::status_out(&state.pg, viewer.user_id, None).await?))
}

/// `POST /api/premium/abbonamento/sospendi/`
async fn suspend(State(state): State<AppState>, RequireUser(viewer): RequireUser) -> AppResult<Json<StatusOut>> {
    act(&state, &viewer, Action::Suspend).await
}

/// `POST /api/premium/abbonamento/riattiva/`
async fn reactivate(State(state): State<AppState>, RequireUser(viewer): RequireUser) -> AppResult<Json<StatusOut>> {
    act(&state, &viewer, Action::Reactivate).await
}

/// `POST /api/premium/abbonamento/annulla/`
async fn cancel(State(state): State<AppState>, RequireUser(viewer): RequireUser) -> AppResult<Json<StatusOut>> {
    act(&state, &viewer, Action::Cancel).await
}
