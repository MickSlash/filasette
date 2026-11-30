//! Parte "sociale" del sito: commenti, profili, amici e liste personali.

pub mod badges;
pub mod comments;
pub mod lists;
pub mod news;
pub mod profile;
pub mod progress;
pub mod recap;
pub mod reports;
pub mod social;
pub mod video_background;
pub mod watched;

use axum::{
    extract::DefaultBodyLimit,
    routing::{delete, get, patch, post},
    Router,
};
use chrono::{DateTime, Utc};

use crate::{
    auth::Viewer,
    error::{AppError, AppResult},
    state::AppState,
};

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/{kind}/{slug}/commenta/", post(comments::create))
        .route("/{kind}/{slug}/commento/{id}/", patch(comments::update).post(comments::update).delete(comments::remove))
        .route("/{kind}/{slug}/commento/{id}/segnala/", post(reports::report))
        .route("/commenti/immagine/", post(comments::upload_image))
        .route("/admin/commenti/segnalati/", get(reports::list))
        .route("/admin/commenti/segnalati/{kind}/{id}/", delete(reports::dismiss))
        .route("/badge/", get(badges::mine))
        .route("/liste/", get(lists::mine).post(lists::create))
        .route("/liste/{slug}/", get(lists::detail).patch(lists::update).delete(lists::remove))
        .route("/liste/{slug}/titoli/", post(lists::item))
        .route("/riepilogo/{anno}/", get(recap::mine))
        .route("/riepilogo/{anno}/condividi/", post(recap::share))
        .route("/riepilogo/{anno}/{username}/", get(recap::public))
        .route("/badge/vetrina/", post(badges::set_showcase))
        .route("/badge/visti/", post(badges::mark_seen))
        .route("/profilo/opzioni/", get(social::options))
        .route("/profilo/{username}/", get(profile::public))
        .route("/my_profile/stato/{kind}/{id}/", get(social::status))
        .route("/my_profile/guarda_dopo/", post(social::watch_later))
        .route("/progresso/", post(progress::save))
        .route("/progresso/{kind}/{id}/", get(progress::for_title))
        .route("/continua/", get(progress::continue_watching))
        .route("/visto/", post(watched::mark))
        .route("/visti/", get(watched::list))
        .route("/novita/", get(news::list))
        .route("/novita/lette/", post(news::mark_read))
        .route("/amici/aggiungi/", post(social::add_friend))
        .route("/amici/rimuovi/", post(social::remove_friend))
        .route("/utenti/", get(social::search_users))
        .route("/my_profile/modifica/", post(profile::edit))
        .route("/my_profile/password/", post(profile::change_password))
        .route("/my_profile/email/", post(profile::change_email))
        .route("/my_profile/username/", post(profile::change_username))
        .route("/my_profile/sfondo-video/", post(video_background::upload).delete(video_background::remove))
        // Avatar + sfondo da 20 MB al massimo
        .layer(DefaultBodyLimit::max(45 * 1024 * 1024))
}

/// Id del profilo di chi scrive, se l'account non è sospeso.
pub async fn ensure_can_post(state: &AppState, viewer: &Viewer) -> AppResult<i32> {
    let profilo = viewer.profilo_id.ok_or(AppError::NotFound)?;
    let (banned, until, reason): (bool, Option<DateTime<Utc>>, Option<String>) =
        sqlx::query_as("SELECT is_banned, banned_until, ban_reason FROM core_profilo WHERE id = $1")
            .bind(profilo)
            .fetch_one(&state.pg)
            .await?;
    let active_ban = banned && until.is_none_or(|u| u > Utc::now());
    if active_ban {
        let mut msg = String::from("Il tuo account è sospeso");
        if let Some(until) = until {
            msg.push_str(&format!(" fino al {}", until.with_timezone(&state.cfg.timezone).format("%d/%m/%Y %H:%M")));
        }
        if let Some(reason) = reason.filter(|r| !r.trim().is_empty()) {
            msg.push_str(&format!(": {}", reason.trim()));
        }
        msg.push('.');
        return Err(AppError::Denied(msg));
    }
    Ok(profilo)
}
