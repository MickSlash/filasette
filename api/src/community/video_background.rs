//! Sfondo video dei commenti: un video caricato dall'utente che scorre dietro i suoi commenti.
//! È una funzione Premium: solo chi ha un abbonamento attivo o un periodo pagato non ancora finito
//! (il badge Commentatore resta, ma non sblocca più niente).
//!
//! Il video viene sempre riconvertito con ffmpeg (mp4 H.264, senza audio, al massimo 960px di larghezza
//! e 30 secondi), così pesa pochi MB e parte su tutti i telefoni. Si salva come riga di
//! `core_commentoprofilo` (la tabella degli sfondi animati di Django) collegata al profilo; la riga e
//! il file si cancellano quando l'utente lo cambia o lo toglie.

use std::{process::Stdio, time::Duration};

use axum::{
    extract::{Multipart, State},
    http::StatusCode,
    Json,
};
use serde_json::{json, Value};
use tokio::process::Command;

use super::ensure_can_post;
use crate::{
    admin::{self, Saved, Upload},
    auth::{RequireUser, Viewer},
    cache,
    error::{AppError, AppResult},
    fmt,
    state::AppState,
    util,
};

/// Cartella degli sfondi video (tra le cartelle gestite: si cancellano quando non servono più).
pub const FOLDER: &str = "sfondi-video";
/// Video più lungo tenuto (secondi).
const MAX_SECONDS: &str = "30";
/// Larghezza massima del video convertito: le card dei commenti non sono più larghe.
const MAX_WIDTH: u32 = 960;
/// Tempo massimo di ffmpeg.
const FFMPEG_TIMEOUT: Duration = Duration::from_secs(120);
/// Caricamenti per utente ogni ora.
const UPLOADS_PER_HOUR: u64 = 6;

/// L'utente può caricare lo sfondo video? Solo se è Premium.
pub async fn unlocked(state: &AppState, viewer: &Viewer) -> AppResult<bool> {
    crate::billing::premium_of(&state.pg, viewer.user_id).await
}

fn ffmpeg_program() -> String {
    std::env::var("FFMPEG_PATH").ok().map(|p| p.trim().to_string()).filter(|p| !p.is_empty()).unwrap_or_else(|| "ffmpeg".into())
}

/// Riconverte il video: mp4 H.264 senza audio, al massimo `MAX_WIDTH` di larghezza e `MAX_SECONDS`.
async fn transcode(input: Vec<u8>) -> AppResult<Vec<u8>> {
    let dir = std::env::temp_dir();
    let id = util::random_alnum(12);
    let source = dir.join(format!("pc-sfondo-{id}.in"));
    let target = dir.join(format!("pc-sfondo-{id}.mp4"));
    tokio::fs::write(&source, &input).await.map_err(|e| AppError::Internal(e.into()))?;

    let scale = format!("scale='min({MAX_WIDTH},iw)':-2,fps=30");
    let mut command = Command::new(ffmpeg_program());
    command
        .args(["-hide_banner", "-loglevel", "error", "-y", "-i"])
        .arg(&source)
        .args(["-t", MAX_SECONDS, "-an", "-vf", &scale])
        .args(["-c:v", "libx264", "-preset", "veryfast", "-crf", "28", "-maxrate", "1500k", "-bufsize", "3000k"])
        .args(["-pix_fmt", "yuv420p", "-movflags", "+faststart"])
        .arg(&target)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    let result = async {
        let child = command.spawn().map_err(|e| {
            if e.kind() == std::io::ErrorKind::NotFound {
                AppError::Internal(anyhow::anyhow!("ffmpeg non è installato sul server"))
            } else {
                AppError::Internal(e.into())
            }
        })?;
        let output = tokio::time::timeout(FFMPEG_TIMEOUT, child.wait_with_output())
            .await
            .map_err(|_| AppError::field("video", "Il video è troppo pesante da convertire: prova con uno più corto."))?
            .map_err(|e| AppError::Internal(e.into()))?;
        if !output.status.success() {
            tracing::info!(errore = %String::from_utf8_lossy(&output.stderr).trim(), "sfondo video non convertito");
            return Err(AppError::field("video", "Questo file non si legge come video: prova con un mp4 o un webm."));
        }
        let bytes = tokio::fs::read(&target).await.map_err(|e| AppError::Internal(e.into()))?;
        if bytes.is_empty() {
            return Err(AppError::field("video", "Questo file non si legge come video: prova con un mp4 o un webm."));
        }
        Ok(bytes)
    }
    .await;
    let _ = tokio::fs::remove_file(&source).await;
    let _ = tokio::fs::remove_file(&target).await;
    result
}

/// Stacca lo sfondo video dal profilo. Restituisce il file da cancellare, se era caricato dall'utente
/// e non lo usa nessun altro (gli sfondi del vecchio catalogo di Django restano).
pub(crate) async fn detach(conn: &mut sqlx::PgConnection, profilo: i32) -> AppResult<Option<String>> {
    let row: Option<(i32, Option<String>)> = sqlx::query_as(
        "SELECT cp.id, cp.immagine_animata FROM core_profilo p JOIN core_commentoprofilo cp ON cp.id = p.commento_immagine_id WHERE p.id = $1",
    )
    .bind(profilo)
    .fetch_optional(&mut *conn)
    .await?;
    sqlx::query("UPDATE core_profilo SET commento_immagine_id = NULL WHERE id = $1").bind(profilo).execute(&mut *conn).await?;
    let Some((id, path)) = row else { return Ok(None) };
    let own = path.as_deref().is_some_and(|p| p.starts_with(&format!("{FOLDER}/")));
    if !own {
        return Ok(None);
    }
    let removed = sqlx::query(
        "DELETE FROM core_commentoprofilo cp WHERE cp.id = $1 AND NOT EXISTS(SELECT 1 FROM core_profilo p WHERE p.commento_immagine_id = cp.id)",
    )
    .bind(id)
    .execute(&mut *conn)
    .await?;
    Ok(if removed.rows_affected() > 0 { path } else { None })
}

/// Toglie lo sfondo video del profilo e cancella il file se era suo (anche dall'area admin).
pub async fn clear(state: &AppState, profilo: i32) -> AppResult<()> {
    let mut tx = state.pg.begin().await?;
    let old = detach(&mut tx, profilo).await?;
    tx.commit().await?;
    admin::delete_managed(state, old).await;
    cache::invalidate_catalog(state).await;
    Ok(())
}

/// `POST /api/my_profile/sfondo-video/` (multipart): il file in `video`.
pub async fn upload(State(state): State<AppState>, RequireUser(viewer): RequireUser, multipart: Multipart) -> AppResult<Json<Value>> {
    let profilo = ensure_can_post(&state, &viewer).await?;
    if !unlocked(&state, &viewer).await? {
        return Err(AppError::Denied(crate::billing::PREMIUM_ONLY.into()));
    }
    cache::rate_limit(&state, &format!("sfondo-video:{}", viewer.user_id), UPLOADS_PER_HOUR, 3600).await?;
    let mut form = Upload::read(multipart).await?;
    // Solo file caricati: i link a video di terzi non si scaricano più
    let Some(input) = form.take_file("video") else {
        return Err(AppError::field("video", "Scegli un video."));
    };
    let video = transcode(input).await?;

    let mut saved = Saved::default();
    let path = admin::save_file(&state, &mut saved, video, FOLDER, &viewer.username, "mp4", "video/mp4").await?;
    let result = async {
        let mut tx = state.pg.begin().await?;
        let old = detach(&mut tx, profilo).await?;
        let title: String = format!("Sfondo di {}", viewer.username).chars().take(60).collect();
        let (id,): (i32,) = sqlx::query_as("INSERT INTO core_commentoprofilo (titolo, immagine_animata) VALUES ($1, $2) RETURNING id")
            .bind(&title)
            .bind(&path)
            .fetch_one(&mut *tx)
            .await?;
        sqlx::query("UPDATE core_profilo SET commento_immagine_id = $1 WHERE id = $2").bind(id).bind(profilo).execute(&mut *tx).await?;
        tx.commit().await?;
        Ok::<_, AppError>(old)
    }
    .await;
    let old = match result {
        Ok(old) => old,
        Err(err) => {
            saved.rollback(&state).await;
            return Err(err);
        }
    };
    admin::delete_managed(&state, old).await;
    cache::invalidate_catalog(&state).await;
    tracing::info!(utente = %viewer.username, %path, "sfondo video caricato");
    Ok(Json(json!({ "immagine_animata": fmt::media_url(&state.cfg.media_base_url, Some(&path)) })))
}

/// `DELETE /api/my_profile/sfondo-video/`
pub async fn remove(State(state): State<AppState>, RequireUser(viewer): RequireUser) -> AppResult<StatusCode> {
    let profilo = viewer.profilo_id.ok_or(AppError::NotFound)?;
    clear(&state, profilo).await?;
    Ok(StatusCode::NO_CONTENT)
}
