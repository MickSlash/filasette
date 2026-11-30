//! Commenti di film, anime e serie TV: scrittura, modifica, eliminazione e immagini allegate.

use axum::{
    extract::{Multipart, Path, State},
    http::StatusCode,
    Json,
};
use chrono::{DateTime, Utc};
use serde::Deserialize;
use serde_json::json;

use super::{ensure_can_post, reports};
use crate::{
    admin::{self, images, Saved, Upload},
    auth::{RequireUser, Viewer},
    cache,
    catalog::{
        kind::Kind,
        model::{CommentAuthorOut, CommentImageOut, CommentOut},
    },
    error::{AppError, AppResult},
    fmt,
    state::AppState,
    util::JsonOrForm,
};

/// Lunghezza massima di un commento (come `Commento.commento` in Django).
pub const MAX_LENGTH: usize = 1000;
/// Commenti per utente ogni minuto.
const COMMENTS_PER_MINUTE: u64 = 5;
/// Immagini per utente ogni 10 minuti.
const IMAGES_PER_WINDOW: u64 = 20;
const MAX_IMAGE_BYTES: usize = 5 * 1024 * 1024;

#[derive(Debug, Deserialize)]
pub struct CommentBody {
    commento: String,
}

fn kind_from(segment: &str) -> AppResult<Kind> {
    Kind::from_path(segment).ok_or(AppError::NotFound)
}

fn clean_text(commento: &str) -> AppResult<String> {
    let text = commento.trim().replace("\r\n", "\n");
    if text.is_empty() {
        return Err(AppError::field("commento", "Il commento è vuoto."));
    }
    if text.chars().count() > MAX_LENGTH {
        return Err(AppError::field("commento", format!("Il commento supera i {MAX_LENGTH} caratteri.")));
    }
    Ok(text)
}

/// Id del titolo pubblicato con questo slug (le bozze non si possono commentare).
async fn media_id(state: &AppState, kind: Kind, slug: &str) -> AppResult<i32> {
    let row: Option<(i32,)> = sqlx::query_as(&format!("SELECT id FROM {} WHERE slug = $1 AND NOT bozza", kind.table()))
        .bind(slug)
        .fetch_optional(&state.pg)
        .await?;
    Ok(row.ok_or(AppError::NotFound)?.0)
}

type CommentDb = (i32, String, DateTime<Utc>, String, String, String, String, Option<String>, Option<i32>, Option<String>, String, Option<String>);

/// Un commento nello stesso formato delle schede del catalogo.
async fn comment_out(state: &AppState, kind: Kind, id: i32) -> AppResult<CommentOut> {
    let sql = format!(
        r#"SELECT c.id, c.commento, c.data_commento, u.username, p.immagine_profilo, p.immagine_mini_profilo,
                  p.background_image, p.bordo_profilo, cp.id, cp.immagine_animata, m.titolo,
                  (SELECT bs.vetrina FROM lc_badge_state bs WHERE bs.profilo_id = p.id)
           FROM {comments} c
           JOIN {media} m ON m.id = c.media_id
           JOIN core_profilo p ON p.id = c.utente_id
           JOIN auth_user u ON u.id = p.user_id
           LEFT JOIN core_commentoprofilo cp ON cp.id = p.commento_immagine_id
           WHERE c.id = $1"#,
        comments = kind.comments_table(),
        media = kind.table()
    );
    let row: Option<CommentDb> = sqlx::query_as(&sql).bind(id).fetch_optional(&state.pg).await?;
    let (id, commento, data, user, img, mini, bg, bordo, cp_id, animata, titolo, badge) = row.ok_or(AppError::NotFound)?;
    let media = state.cfg.media_base_url.as_str();
    Ok(CommentOut {
        id,
        utente: CommentAuthorOut {
            user,
            immagine_profilo: fmt::media_url(media, Some(&img)),
            immagine_mini_profilo: fmt::media_url(media, Some(&mini)),
            background_image: fmt::media_url(media, Some(&bg)),
            bordo_profilo: bordo.filter(|b| !b.is_empty()),
            commento_immagine: cp_id.map(|id| CommentImageOut { id, immagine_animata: fmt::media_url(media, animata.as_deref()) }),
            badge,
        },
        media: titolo,
        commento,
        data_commento: fmt::datetime(data, state.cfg.timezone),
    })
}

/// Percorsi (relativi allo storage) delle immagini caricate da noi e citate nel testo come `[img]url[/img]`.
pub fn uploaded_images(text: &str, media_base: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut rest = text;
    while let Some(start) = rest.find("[img]") {
        rest = &rest[start + 5..];
        let Some(end) = rest.find("[/img]") else { break };
        let url = rest[..end].trim();
        if let Some(path) = url.strip_prefix(media_base) {
            if path.starts_with(images::COMMENT.folder) && !path.contains("..") {
                out.push(path.to_string());
            }
        }
        rest = &rest[end + 6..];
    }
    out
}

/// `POST /api/{kind}/{slug}/commenta/` con `commento` → 201 con il commento creato.
pub async fn create(
    State(state): State<AppState>,
    RequireUser(viewer): RequireUser,
    Path((segment, slug)): Path<(String, String)>,
    JsonOrForm(body): JsonOrForm<CommentBody>,
) -> AppResult<(StatusCode, Json<CommentOut>)> {
    let kind = kind_from(&segment)?;
    let profilo = ensure_can_post(&state, &viewer).await?;
    let text = clean_text(&body.commento)?;
    let media_id = media_id(&state, kind, &slug).await?;
    // Un commento per utente su ogni titolo (come nel vecchio sito): si modifica quello
    let (exists,): (bool,) = sqlx::query_as(&format!(
        "SELECT EXISTS(SELECT 1 FROM {} WHERE media_id = $1 AND utente_id = $2)",
        kind.comments_table()
    ))
    .bind(media_id)
    .bind(profilo)
    .fetch_one(&state.pg)
    .await?;
    if exists {
        return Err(AppError::field("commento", "Hai già commentato questo titolo: puoi modificare il tuo commento."));
    }
    cache::rate_limit(&state, &format!("comment:{}", viewer.user_id), COMMENTS_PER_MINUTE, 60).await?;

    let (id,): (i32,) = sqlx::query_as(&format!(
        "INSERT INTO {} (commento, data_commento, utente_id, media_id) VALUES ($1, now(), $2, $3) RETURNING id",
        kind.comments_table()
    ))
    .bind(&text)
    .bind(profilo)
    .bind(media_id)
    .fetch_one(&state.pg)
    .await?;
    super::badges::after_action(&state, Some(profilo)).await;
    cache::invalidate_catalog(&state).await;
    Ok((StatusCode::CREATED, Json(comment_out(&state, kind, id).await?)))
}

/// Commento modificabile da chi lo fa: l'autore o lo staff. Restituisce il testo attuale.
async fn owned_comment(state: &AppState, kind: Kind, slug: &str, id: i32, viewer: &Viewer) -> AppResult<String> {
    let sql = format!(
        "SELECT c.utente_id, c.commento FROM {} c JOIN {} m ON m.id = c.media_id WHERE c.id = $1 AND m.slug = $2",
        kind.comments_table(),
        kind.table()
    );
    let row: Option<(i32, String)> = sqlx::query_as(&sql).bind(id).bind(slug).fetch_optional(&state.pg).await?;
    let (author, text) = row.ok_or(AppError::NotFound)?;
    if !viewer.is_staff && viewer.profilo_id != Some(author) {
        return Err(AppError::Denied("Puoi modificare o eliminare solo i tuoi commenti.".into()));
    }
    Ok(text)
}

/// `PATCH /api/{kind}/{slug}/commento/{id}/` con `commento` (anche in POST).
pub async fn update(
    State(state): State<AppState>,
    RequireUser(viewer): RequireUser,
    Path((segment, slug, id)): Path<(String, String, i32)>,
    JsonOrForm(body): JsonOrForm<CommentBody>,
) -> AppResult<Json<CommentOut>> {
    let kind = kind_from(&segment)?;
    if !viewer.is_staff {
        ensure_can_post(&state, &viewer).await?;
    }
    let old = owned_comment(&state, kind, &slug, id, &viewer).await?;
    let text = clean_text(&body.commento)?;
    sqlx::query(&format!("UPDATE {} SET commento = $1 WHERE id = $2", kind.comments_table()))
        .bind(&text)
        .bind(id)
        .execute(&state.pg)
        .await?;
    // Immagini tolte dal testo: non servono più
    let base = state.cfg.media_base_url.as_str();
    let still_used = uploaded_images(&text, base);
    admin::delete_managed(&state, uploaded_images(&old, base).into_iter().filter(|p| !still_used.contains(p))).await;
    cache::invalidate_catalog(&state).await;
    Ok(Json(comment_out(&state, kind, id).await?))
}

/// `DELETE /api/{kind}/{slug}/commento/{id}/`
pub async fn remove(
    State(state): State<AppState>,
    RequireUser(viewer): RequireUser,
    Path((segment, slug, id)): Path<(String, String, i32)>,
) -> AppResult<StatusCode> {
    let kind = kind_from(&segment)?;
    let old = owned_comment(&state, kind, &slug, id, &viewer).await?;
    sqlx::query(&format!("DELETE FROM {} WHERE id = $1", kind.comments_table()))
        .bind(id)
        .execute(&state.pg)
        .await?;
    reports::clear(&state, kind, id).await?;
    admin::delete_managed(&state, uploaded_images(&old, &state.cfg.media_base_url)).await;
    cache::invalidate_catalog(&state).await;
    if viewer.is_staff {
        tracing::info!(kind = kind.path(), id, staff = %viewer.username, "commento eliminato dallo staff");
    }
    Ok(StatusCode::NO_CONTENT)
}

/// `POST /api/commenti/immagine/` (multipart, campo `image`) → `{"url": "..."}` da inserire
/// nel commento come `[img]url[/img]`. Le immagini diventano WebP; le GIF animate restano GIF.
pub async fn upload_image(
    State(state): State<AppState>,
    RequireUser(viewer): RequireUser,
    multipart: Multipart,
) -> AppResult<Json<serde_json::Value>> {
    ensure_can_post(&state, &viewer).await?;
    cache::rate_limit(&state, &format!("comment-img:{}", viewer.user_id), IMAGES_PER_WINDOW, 600).await?;
    let mut upload = Upload::read(multipart).await?;
    let bytes = upload.take_file("image").ok_or_else(|| AppError::field("image", "Nessuna immagine ricevuta."))?;
    if bytes.len() > MAX_IMAGE_BYTES {
        return Err(AppError::field("image", "L'immagine supera i 5 MB."));
    }

    let mut saved = Saved::default();
    let name = format!("commento-{}", viewer.username);
    let path = if images::is_animated_gif(&bytes) {
        admin::save_file(&state, &mut saved, bytes, images::COMMENT.folder, &name, "gif", "image/gif").await?
    } else {
        admin::save_image(&state, &mut saved, bytes, images::COMMENT, &name, "image").await?
    };
    let url = fmt::media_url(&state.cfg.media_base_url, Some(&path)).unwrap_or_default();
    Ok(Json(json!({ "url": url })))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn immagini_caricate_nel_testo() {
        let base = "https://cdn.example.com/media/";
        let text = "ciao [img]https://cdn.example.com/media/commenti/2026/10/a.webp[/img] e \
                    [img]https://altro.sito/x.png[/img] [img] https://cdn.example.com/media/commenti/b.gif [/img]";
        assert_eq!(uploaded_images(text, base), vec!["commenti/2026/10/a.webp", "commenti/b.gif"]);
        assert!(uploaded_images("[img]https://cdn.example.com/media/poster/x.webp[/img]", base).is_empty());
    }
}
