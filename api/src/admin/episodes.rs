//! Stagioni ed episodi di anime e serie TV.

use std::collections::HashSet;

use axum::{
    extract::{Multipart, Path, State},
    http::StatusCode,
    Json,
};
use serde::{Deserialize, Serialize};
use serde_json::json;

use super::{delete_managed, images, parse_number, save_image, series_kind, titles::EpisodeEdit, Errors, Saved, Upload};
use crate::{
    auth::RequireStaff,
    cache,
    catalog::kind::Kind,
    error::{AppError, AppResult},
    fmt,
    state::AppState,
    streaming,
    util::JsonOrForm,
};

/// Massimo di episodi inseribili in una sola richiesta "in blocco".
const MAX_BULK: usize = 300;

/// (id del titolo, numero della stagione, titolo) di una stagione.
async fn season_info(state: &AppState, kind: Kind, season_id: i32) -> AppResult<(i32, i32, String)> {
    let tables = kind.season_tables().ok_or(AppError::NotFound)?;
    let sql = format!(
        "SELECT s.{fk}, s.numero_stagione, m.titolo FROM {seasons} s JOIN {media} m ON m.id = s.{fk} WHERE s.id = $1",
        fk = tables.season_fk,
        seasons = tables.seasons,
        media = kind.table()
    );
    sqlx::query_as(&sql).bind(season_id).fetch_optional(&state.pg).await?.ok_or(AppError::NotFound)
}

fn link_title(titolo: &str, season: i32, episode: i32) -> String {
    format!("{titolo} S{season:02}E{episode:02}")
}

async fn episode_number_taken(state: &AppState, kind: Kind, season_id: i32, numero: i32, except: Option<i32>) -> AppResult<bool> {
    let tables = kind.season_tables().ok_or(AppError::NotFound)?;
    let sql = format!(
        "SELECT EXISTS(SELECT 1 FROM {} WHERE stagione_id = $1 AND numero_episodio = $2 AND id <> $3)",
        tables.episodes
    );
    let (taken,): (bool,) = sqlx::query_as(&sql).bind(season_id).bind(numero).bind(except.unwrap_or(-1)).fetch_one(&state.pg).await?;
    Ok(taken)
}

async fn touch_title(state: &AppState, kind: Kind, media_id: i32) -> AppResult<()> {
    sqlx::query(&format!("UPDATE {} SET aggiornato_in_data = now() WHERE id = $1", kind.table()))
        .bind(media_id)
        .execute(&state.pg)
        .await?;
    cache::invalidate_catalog(state).await;
    Ok(())
}

/// Cancella i riferimenti generici agli episodi indicati (es. "continua a guardare").
async fn delete_episode_refs(state: &AppState, kind: Kind, episode_ids: &[i32]) -> AppResult<()> {
    let (_, Some((app, model))) = kind.content_types() else { return Ok(()) };
    if episode_ids.is_empty() {
        return Ok(());
    }
    for table in ["core_riprendivideo", "core_illusionevoto"] {
        sqlx::query(&format!(
            "DELETE FROM {table} WHERE object_id = ANY($3) AND content_type_id = \
             (SELECT id FROM django_content_type WHERE app_label = $1 AND model = $2)"
        ))
        .bind(app)
        .bind(model)
        .bind(episode_ids)
        .execute(&state.pg)
        .await?;
    }
    Ok(())
}

// ---------- Stagioni ----------

#[derive(Debug, Deserialize)]
pub struct SeasonBody {
    numero_stagione: String,
}

#[derive(Debug, Serialize)]
pub struct SeasonOut {
    id: i32,
    numero_stagione: i32,
}

/// `POST /api/admin/{kind}/{id}/stagioni/` con `numero_stagione` (0 = speciali).
pub async fn create_season(
    State(state): State<AppState>,
    RequireStaff(_): RequireStaff,
    Path((segment, media_id)): Path<(String, i32)>,
    JsonOrForm(body): JsonOrForm<SeasonBody>,
) -> AppResult<(StatusCode, Json<SeasonOut>)> {
    let kind = series_kind(&segment)?;
    let tables = kind.season_tables().ok_or(AppError::NotFound)?;
    let numero = match body.numero_stagione.trim().parse::<i32>() {
        Ok(n) if (0..=999).contains(&n) => n,
        _ => return Err(AppError::field("numero_stagione", "Inserisci un numero da 0 a 999 (0 = speciali).")),
    };
    let (exists,): (bool,) = sqlx::query_as(&format!("SELECT EXISTS(SELECT 1 FROM {} WHERE id = $1)", kind.table()))
        .bind(media_id)
        .fetch_one(&state.pg)
        .await?;
    if !exists {
        return Err(AppError::NotFound);
    }
    let (taken,): (bool,) = sqlx::query_as(&format!(
        "SELECT EXISTS(SELECT 1 FROM {} WHERE {} = $1 AND numero_stagione = $2)",
        tables.seasons, tables.season_fk
    ))
    .bind(media_id)
    .bind(numero)
    .fetch_one(&state.pg)
    .await?;
    if taken {
        return Err(AppError::field("numero_stagione", "Questa stagione esiste già."));
    }
    let (id,): (i32,) = sqlx::query_as(&format!(
        "INSERT INTO {} (numero_stagione, {}) VALUES ($1, $2) RETURNING id",
        tables.seasons, tables.season_fk
    ))
    .bind(numero)
    .bind(media_id)
    .fetch_one(&state.pg)
    .await?;
    touch_title(&state, kind, media_id).await?;
    Ok((StatusCode::CREATED, Json(SeasonOut { id, numero_stagione: numero })))
}

/// `DELETE /api/admin/{kind}/stagioni/{season_id}/`: la stagione con i suoi episodi.
pub async fn delete_season(
    State(state): State<AppState>,
    RequireStaff(_): RequireStaff,
    Path((segment, season_id)): Path<(String, i32)>,
) -> AppResult<StatusCode> {
    let kind = series_kind(&segment)?;
    let tables = kind.season_tables().ok_or(AppError::NotFound)?;
    let (media_id, _, _) = season_info(&state, kind, season_id).await?;

    let episodes: Vec<(i32, String, Option<String>)> =
        sqlx::query_as(&format!("SELECT id, streaming_link, thumbnail FROM {} WHERE stagione_id = $1", tables.episodes))
            .bind(season_id)
            .fetch_all(&state.pg)
            .await?;
    let specials: Vec<(i32, String, Option<String>)> = if kind == Kind::Anime {
        sqlx::query_as(r#"SELECT id, streaming_link, thumbnail FROM "Anime_specialivideo" WHERE stagione_id = $1"#)
            .bind(season_id)
            .fetch_all(&state.pg)
            .await?
    } else {
        Vec::new()
    };

    let mut tx = state.pg.begin().await?;
    sqlx::query(&format!("DELETE FROM {} WHERE stagione_id = $1", tables.episodes)).bind(season_id).execute(&mut *tx).await?;
    if kind == Kind::Anime {
        sqlx::query(r#"DELETE FROM "Anime_specialivideo" WHERE stagione_id = $1"#).bind(season_id).execute(&mut *tx).await?;
    }
    sqlx::query(&format!("DELETE FROM {} WHERE id = $1", tables.seasons)).bind(season_id).execute(&mut *tx).await?;
    tx.commit().await?;

    let episode_ids: Vec<i32> = episodes.iter().map(|e| e.0).collect();
    delete_episode_refs(&state, kind, &episode_ids).await?;
    let players: Vec<String> = episodes.iter().chain(&specials).map(|e| e.1.clone()).collect();
    streaming::delete_links(&state, &players).await?;
    delete_managed(&state, episodes.into_iter().chain(specials).filter_map(|e| e.2)).await;
    touch_title(&state, kind, media_id).await?;
    Ok(StatusCode::NO_CONTENT)
}

// ---------- Episodi ----------

type EpisodeRow = (i32, i32, i32, String, String, Option<String>);

async fn load_episode(state: &AppState, kind: Kind, episode_id: i32) -> AppResult<EpisodeRow> {
    let tables = kind.season_tables().ok_or(AppError::NotFound)?;
    sqlx::query_as(&format!(
        "SELECT id, stagione_id, numero_episodio, nome_episodio, streaming_link, thumbnail FROM {} WHERE id = $1",
        tables.episodes
    ))
    .bind(episode_id)
    .fetch_optional(&state.pg)
    .await?
    .ok_or(AppError::NotFound)
}

async fn episode_out(state: &AppState, kind: Kind, episode_id: i32) -> AppResult<EpisodeEdit> {
    let (id, _, numero, nome, player, thumb) = load_episode(state, kind, episode_id).await?;
    let links = streaming::raw_links_for(state, &[player.as_str()]).await?;
    Ok(EpisodeEdit {
        id,
        numero_episodio: numero,
        nome_episodio: nome,
        streaming_url: links.get(&player).cloned(),
        thumbnail: fmt::media_url(&state.cfg.media_base_url, thumb.as_deref()),
    })
}

struct EpisodeInput {
    numero: i32,
    nome: String,
    url: String,
}

fn validate_episode(upload: &Upload) -> AppResult<EpisodeInput> {
    let mut errors = Errors::default();
    let numero = parse_number(&mut errors, upload, "numero_episodio", 0, 9999);
    let nome = errors.optional(upload, "nome_episodio", 200).unwrap_or_default();
    if nome.is_empty() {
        errors.add("nome_episodio", "Il nome dell'episodio è obbligatorio.");
    }
    let url = errors.video_url(upload, "streaming_url");
    if url.is_none() {
        errors.add("streaming_url", "Il link del video è obbligatorio.");
    }
    errors.into_result()?;
    Ok(EpisodeInput { numero, nome, url: url.unwrap_or_default() })
}

/// `POST /api/admin/{kind}/stagioni/{season_id}/episodi/` (multipart):
/// `numero_episodio`, `nome_episodio`, `streaming_url`, file `thumbnail` facoltativo.
pub async fn create_episode(
    State(state): State<AppState>,
    RequireStaff(_): RequireStaff,
    Path((segment, season_id)): Path<(String, i32)>,
    multipart: Multipart,
) -> AppResult<(StatusCode, Json<EpisodeEdit>)> {
    let kind = series_kind(&segment)?;
    let tables = kind.season_tables().ok_or(AppError::NotFound)?;
    let (media_id, season_number, titolo) = season_info(&state, kind, season_id).await?;
    let mut upload = Upload::read(multipart).await?;
    let input = validate_episode(&upload)?;
    if episode_number_taken(&state, kind, season_id, input.numero, None).await? {
        return Err(AppError::field("numero_episodio", "In questa stagione c'è già un episodio con questo numero."));
    }

    let mut saved = Saved::default();
    let result = async {
        let label = link_title(&titolo, season_number, input.numero);
        let thumbnail = match upload.take_file("thumbnail") {
            Some(bytes) => Some(save_image(&state, &mut saved, bytes, images::THUMBNAIL, &label, "thumbnail").await?),
            None => None,
        };
        let (_, player) = streaming::create_link(&state, &label, &input.url).await?;
        saved.players.push(player.clone());
        let (id,): (i32,) = sqlx::query_as(&format!(
            "INSERT INTO {} (numero_episodio, streaming_link, stagione_id, nome_episodio, thumbnail) VALUES ($1, $2, $3, $4, $5) RETURNING id",
            tables.episodes
        ))
        .bind(input.numero)
        .bind(&player)
        .bind(season_id)
        .bind(&input.nome)
        .bind(&thumbnail)
        .fetch_one(&state.pg)
        .await?;
        Ok::<i32, AppError>(id)
    }
    .await;
    let id = match result {
        Ok(id) => id,
        Err(err) => {
            saved.rollback(&state).await;
            return Err(err);
        }
    };
    touch_title(&state, kind, media_id).await?;
    Ok((StatusCode::CREATED, Json(episode_out(&state, kind, id).await?)))
}

#[derive(Debug, Deserialize)]
pub struct BulkEpisode {
    numero_episodio: i32,
    nome_episodio: String,
    streaming_url: String,
}

#[derive(Debug, Deserialize)]
pub struct BulkBody {
    episodi: Vec<BulkEpisode>,
}

/// `POST /api/admin/{kind}/stagioni/{season_id}/episodi/blocco/` (JSON):
/// `{"episodi": [{"numero_episodio", "nome_episodio", "streaming_url"}, ...]}`.
/// Tutti o nessuno: se una riga non è valida non viene creato niente.
pub async fn bulk_episodes(
    State(state): State<AppState>,
    RequireStaff(_): RequireStaff,
    Path((segment, season_id)): Path<(String, i32)>,
    Json(body): Json<BulkBody>,
) -> AppResult<(StatusCode, Json<serde_json::Value>)> {
    let kind = series_kind(&segment)?;
    let tables = kind.season_tables().ok_or(AppError::NotFound)?;
    let (media_id, season_number, titolo) = season_info(&state, kind, season_id).await?;
    if body.episodi.is_empty() {
        return Err(AppError::field("episodi", "Nessun episodio da inserire."));
    }
    if body.episodi.len() > MAX_BULK {
        return Err(AppError::field("episodi", format!("Al massimo {MAX_BULK} episodi per volta.")));
    }

    let existing: Vec<(i32,)> = sqlx::query_as(&format!("SELECT numero_episodio FROM {} WHERE stagione_id = $1", tables.episodes))
        .bind(season_id)
        .fetch_all(&state.pg)
        .await?;
    let mut taken: HashSet<i32> = existing.into_iter().map(|(n,)| n).collect();
    let mut problems = Vec::new();
    for (i, ep) in body.episodi.iter().enumerate() {
        let row = i + 1;
        let nome = ep.nome_episodio.trim();
        let url = ep.streaming_url.trim();
        if !(0..=9999).contains(&ep.numero_episodio) {
            problems.push(format!("Riga {row}: numero episodio non valido."));
        } else if !taken.insert(ep.numero_episodio) {
            problems.push(format!("Riga {row}: l'episodio {} esiste già.", ep.numero_episodio));
        }
        if nome.is_empty() || nome.chars().count() > 200 {
            problems.push(format!("Riga {row}: nome mancante o più lungo di 200 caratteri."));
        }
        if !url.starts_with("https://") || url.len() > 255 {
            problems.push(format!("Riga {row}: il link deve iniziare con https:// (massimo 255 caratteri)."));
        }
    }
    if !problems.is_empty() {
        return Err(AppError::Fields(json!({ "episodi": problems })));
    }

    let mut saved = Saved::default();
    let result = async {
        let mut players = Vec::with_capacity(body.episodi.len());
        for ep in &body.episodi {
            let (_, player) = streaming::create_link(&state, &link_title(&titolo, season_number, ep.numero_episodio), ep.streaming_url.trim()).await?;
            saved.players.push(player.clone());
            players.push(player);
        }
        let mut tx = state.pg.begin().await?;
        for (ep, player) in body.episodi.iter().zip(&players) {
            sqlx::query(&format!(
                "INSERT INTO {} (numero_episodio, streaming_link, stagione_id, nome_episodio, thumbnail) VALUES ($1, $2, $3, $4, NULL)",
                tables.episodes
            ))
            .bind(ep.numero_episodio)
            .bind(player)
            .bind(season_id)
            .bind(ep.nome_episodio.trim())
            .execute(&mut *tx)
            .await?;
        }
        tx.commit().await?;
        Ok::<usize, AppError>(players.len())
    }
    .await;
    let created = match result {
        Ok(n) => n,
        Err(err) => {
            saved.rollback(&state).await;
            return Err(err);
        }
    };
    touch_title(&state, kind, media_id).await?;
    Ok((StatusCode::CREATED, Json(json!({ "creati": created }))))
}

/// `POST /api/admin/{kind}/episodi/{episode_id}/` (multipart): stessi campi della creazione,
/// più `rimuovi_thumbnail`. Una nuova `thumbnail` sostituisce quella attuale.
pub async fn update_episode(
    State(state): State<AppState>,
    RequireStaff(_): RequireStaff,
    Path((segment, episode_id)): Path<(String, i32)>,
    multipart: Multipart,
) -> AppResult<Json<EpisodeEdit>> {
    let kind = series_kind(&segment)?;
    let tables = kind.season_tables().ok_or(AppError::NotFound)?;
    let (_, season_id, _, _, current_player, current_thumb) = load_episode(&state, kind, episode_id).await?;
    let (media_id, season_number, titolo) = season_info(&state, kind, season_id).await?;
    let mut upload = Upload::read(multipart).await?;
    let input = validate_episode(&upload)?;
    if episode_number_taken(&state, kind, season_id, input.numero, Some(episode_id)).await? {
        return Err(AppError::field("numero_episodio", "In questa stagione c'è già un episodio con questo numero."));
    }

    let label = link_title(&titolo, season_number, input.numero);
    let mut saved = Saved::default();
    let result = async {
        let thumbnail = match upload.take_file("thumbnail") {
            Some(bytes) => Some(Some(save_image(&state, &mut saved, bytes, images::THUMBNAIL, &label, "thumbnail").await?)),
            None if upload.flag("rimuovi_thumbnail") => Some(None),
            None => None,
        };
        let mut player = current_player.clone();
        if !streaming::update_link(&state, &player, &input.url).await? {
            let (_, new_player) = streaming::create_link(&state, &label, &input.url).await?;
            saved.players.push(new_player.clone());
            player = new_player;
        }
        let final_thumb = thumbnail.clone().unwrap_or(current_thumb.clone());
        sqlx::query(&format!(
            "UPDATE {} SET numero_episodio = $1, nome_episodio = $2, streaming_link = $3, thumbnail = $4 WHERE id = $5",
            tables.episodes
        ))
        .bind(input.numero)
        .bind(&input.nome)
        .bind(&player)
        .bind(&final_thumb)
        .bind(episode_id)
        .execute(&state.pg)
        .await?;
        Ok::<bool, AppError>(thumbnail.is_some())
    }
    .await;
    let thumb_replaced = match result {
        Ok(replaced) => replaced,
        Err(err) => {
            saved.rollback(&state).await;
            return Err(err);
        }
    };
    if thumb_replaced {
        delete_managed(&state, current_thumb).await;
    }
    touch_title(&state, kind, media_id).await?;
    Ok(Json(episode_out(&state, kind, episode_id).await?))
}

/// `DELETE /api/admin/{kind}/episodi/{episode_id}/`
pub async fn delete_episode(
    State(state): State<AppState>,
    RequireStaff(_): RequireStaff,
    Path((segment, episode_id)): Path<(String, i32)>,
) -> AppResult<StatusCode> {
    let kind = series_kind(&segment)?;
    let tables = kind.season_tables().ok_or(AppError::NotFound)?;
    let (_, season_id, _, _, player, thumb) = load_episode(&state, kind, episode_id).await?;
    let (media_id, _, _) = season_info(&state, kind, season_id).await?;
    sqlx::query(&format!("DELETE FROM {} WHERE id = $1", tables.episodes)).bind(episode_id).execute(&state.pg).await?;
    delete_episode_refs(&state, kind, &[episode_id]).await?;
    streaming::delete_links(&state, &[player]).await?;
    delete_managed(&state, thumb).await;
    touch_title(&state, kind, media_id).await?;
    Ok(StatusCode::NO_CONTENT)
}

// ---------- Video speciali (solo anime) ----------
//
// Gli speciali (OVA, corti, extra) stanno in "Anime_specialivideo", agganciati a una stagione
// (di solito la 0, "Speciali"): non hanno un numero, solo titolo, link e miniatura.

#[derive(Debug, Serialize)]
pub struct SpecialOut {
    id: i32,
    titolo: String,
    streaming_url: Option<String>,
    thumbnail: Option<String>,
}

/// (id, stagione, titolo, link del player, miniatura)
type SpecialRow = (i32, i32, String, String, Option<String>);

async fn load_special(state: &AppState, special_id: i32) -> AppResult<SpecialRow> {
    sqlx::query_as(r#"SELECT id, stagione_id, titolo, streaming_link, thumbnail FROM "Anime_specialivideo" WHERE id = $1"#)
        .bind(special_id)
        .fetch_optional(&state.pg)
        .await?
        .ok_or(AppError::NotFound)
}

async fn special_out(state: &AppState, special_id: i32) -> AppResult<SpecialOut> {
    let (id, _, titolo, player, thumb) = load_special(state, special_id).await?;
    let links = streaming::raw_links_for(state, &[player.as_str()]).await?;
    Ok(SpecialOut {
        id,
        titolo,
        streaming_url: links.get(&player).cloned(),
        thumbnail: fmt::media_url(&state.cfg.media_base_url, thumb.as_deref()),
    })
}

fn only_anime(segment: &str) -> AppResult<Kind> {
    match series_kind(segment)? {
        Kind::Anime => Ok(Kind::Anime),
        _ => Err(AppError::BadRequest("I video speciali esistono solo per gli anime.".into())),
    }
}

/// Titolo e link di uno speciale (link obbligatorio come per gli episodi)
fn validate_special(upload: &Upload) -> AppResult<(String, String)> {
    let mut errors = Errors::default();
    let titolo = errors.optional(upload, "titolo", 120).unwrap_or_default();
    if titolo.is_empty() {
        errors.add("titolo", "Il titolo dello speciale è obbligatorio.");
    }
    let url = errors.video_url(upload, "streaming_url");
    if url.is_none() {
        errors.add("streaming_url", "Il link del video è obbligatorio.");
    }
    errors.into_result()?;
    Ok((titolo, url.unwrap_or_default()))
}

/// `POST /api/admin/anime/stagioni/{season_id}/speciali/` (multipart): `titolo`, `streaming_url`,
/// file `thumbnail` facoltativo.
pub async fn create_special(
    State(state): State<AppState>,
    RequireStaff(_): RequireStaff,
    Path((segment, season_id)): Path<(String, i32)>,
    multipart: Multipart,
) -> AppResult<(StatusCode, Json<SpecialOut>)> {
    let kind = only_anime(&segment)?;
    let (media_id, _, titolo_anime) = season_info(&state, kind, season_id).await?;
    let mut upload = Upload::read(multipart).await?;
    let (titolo, url) = validate_special(&upload)?;

    let mut saved = Saved::default();
    let result = async {
        let label = format!("{titolo_anime} - {titolo}");
        let thumbnail = match upload.take_file("thumbnail") {
            Some(bytes) => Some(save_image(&state, &mut saved, bytes, images::THUMBNAIL, &label, "thumbnail").await?),
            None => None,
        };
        let (_, player) = streaming::create_link(&state, &label, &url).await?;
        saved.players.push(player.clone());
        let (id,): (i32,) = sqlx::query_as(
            r#"INSERT INTO "Anime_specialivideo" (titolo, streaming_link, stagione_id, thumbnail) VALUES ($1, $2, $3, $4) RETURNING id"#,
        )
        .bind(&titolo)
        .bind(&player)
        .bind(season_id)
        .bind(&thumbnail)
        .fetch_one(&state.pg)
        .await?;
        Ok::<i32, AppError>(id)
    }
    .await;
    let id = match result {
        Ok(id) => id,
        Err(err) => {
            saved.rollback(&state).await;
            return Err(err);
        }
    };
    touch_title(&state, kind, media_id).await?;
    Ok((StatusCode::CREATED, Json(special_out(&state, id).await?)))
}

/// `POST /api/admin/anime/speciali/{special_id}/` (multipart): come la creazione, più
/// `rimuovi_thumbnail`. Una nuova `thumbnail` sostituisce quella attuale.
pub async fn update_special(
    State(state): State<AppState>,
    RequireStaff(_): RequireStaff,
    Path((segment, special_id)): Path<(String, i32)>,
    multipart: Multipart,
) -> AppResult<Json<SpecialOut>> {
    let kind = only_anime(&segment)?;
    let (_, season_id, _, current_player, current_thumb) = load_special(&state, special_id).await?;
    let (media_id, _, titolo_anime) = season_info(&state, kind, season_id).await?;
    let mut upload = Upload::read(multipart).await?;
    let (titolo, url) = validate_special(&upload)?;

    let label = format!("{titolo_anime} - {titolo}");
    let mut saved = Saved::default();
    let result = async {
        let thumbnail = match upload.take_file("thumbnail") {
            Some(bytes) => Some(Some(save_image(&state, &mut saved, bytes, images::THUMBNAIL, &label, "thumbnail").await?)),
            None if upload.flag("rimuovi_thumbnail") => Some(None),
            None => None,
        };
        let mut player = current_player.clone();
        if !streaming::update_link(&state, &player, &url).await? {
            let (_, new_player) = streaming::create_link(&state, &label, &url).await?;
            saved.players.push(new_player.clone());
            player = new_player;
        }
        let final_thumb = thumbnail.clone().unwrap_or(current_thumb.clone());
        sqlx::query(r#"UPDATE "Anime_specialivideo" SET titolo = $1, streaming_link = $2, thumbnail = $3 WHERE id = $4"#)
            .bind(&titolo)
            .bind(&player)
            .bind(&final_thumb)
            .bind(special_id)
            .execute(&state.pg)
            .await?;
        Ok::<bool, AppError>(thumbnail.is_some())
    }
    .await;
    let thumb_replaced = match result {
        Ok(replaced) => replaced,
        Err(err) => {
            saved.rollback(&state).await;
            return Err(err);
        }
    };
    if thumb_replaced {
        delete_managed(&state, current_thumb).await;
    }
    touch_title(&state, kind, media_id).await?;
    Ok(Json(special_out(&state, special_id).await?))
}

/// `DELETE /api/admin/anime/speciali/{special_id}/`
pub async fn delete_special(
    State(state): State<AppState>,
    RequireStaff(_): RequireStaff,
    Path((segment, special_id)): Path<(String, i32)>,
) -> AppResult<StatusCode> {
    let kind = only_anime(&segment)?;
    let (_, season_id, _, player, thumb) = load_special(&state, special_id).await?;
    let (media_id, _, _) = season_info(&state, kind, season_id).await?;
    sqlx::query(r#"DELETE FROM "Anime_specialivideo" WHERE id = $1"#).bind(special_id).execute(&state.pg).await?;
    // Riferimenti generici ("continua a guardare") allo speciale
    for table in ["core_riprendivideo", "core_illusionevoto"] {
        sqlx::query(&format!(
            "DELETE FROM {table} WHERE object_id = $1 AND content_type_id = \
             (SELECT id FROM django_content_type WHERE app_label = 'Anime' AND model = 'specialivideo')"
        ))
        .bind(special_id)
        .execute(&state.pg)
        .await?;
    }
    streaming::delete_links(&state, &[player]).await?;
    delete_managed(&state, thumb).await;
    touch_title(&state, kind, media_id).await?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Debug, Deserialize)]
pub struct EpisodeName {
    numero_episodio: i32,
    nome_episodio: String,
    /// Miniatura di TMDB (`https://image.tmdb.org/...`), facoltativa
    miniatura_url: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct NamesBody {
    episodi: Vec<EpisodeName>,
    /// true = le miniature di TMDB sostituiscono anche quelle già presenti
    #[serde(default)]
    sostituisci_miniature: bool,
    /// true = gli episodi che mancano vengono creati, senza link di Filasette (il link si
    /// aggiunge poi dall'admin)
    #[serde(default)]
    crea_mancanti: bool,
}

/// `POST /api/admin/{kind}/stagioni/{season_id}/nomi/` (JSON): rinomina gli episodi esistenti
/// in base al numero (es. nomi presi da TMDB) e, se indicate, scarica le miniature.
/// Con `crea_mancanti` crea anche gli episodi che non ci sono (senza link).
/// `{"episodi": [{"numero_episodio", "nome_episodio", "miniatura_url"?}], "sostituisci_miniature": false, "crea_mancanti": false}`
pub async fn rename_episodes(
    State(state): State<AppState>,
    RequireStaff(_): RequireStaff,
    Path((segment, season_id)): Path<(String, i32)>,
    Json(body): Json<NamesBody>,
) -> AppResult<Json<serde_json::Value>> {
    let kind = series_kind(&segment)?;
    let tables = kind.season_tables().ok_or(AppError::NotFound)?;
    let (media_id, season_number, titolo) = season_info(&state, kind, season_id).await?;
    if body.episodi.len() > MAX_BULK {
        return Err(AppError::field("episodi", format!("Al massimo {MAX_BULK} episodi per volta.")));
    }
    let mut existing: Vec<(i32, i32, String, Option<String>)> = sqlx::query_as(&format!(
        "SELECT id, numero_episodio, nome_episodio, thumbnail FROM {} WHERE stagione_id = $1",
        tables.episodes
    ))
    .bind(season_id)
    .fetch_all(&state.pg)
    .await?;

    let mut renamed = 0;
    let mut created = 0;
    let mut thumbs = 0;
    let mut missing = Vec::new();
    let mut replaced = Vec::new();
    for ep in &body.episodi {
        let name: String = ep.nome_episodio.trim().chars().take(200).collect();
        if !existing.iter().any(|(_, n, ..)| *n == ep.numero_episodio) {
            if !body.crea_mancanti || name.is_empty() || !(0..=9999).contains(&ep.numero_episodio) {
                missing.push(ep.numero_episodio);
                continue;
            }
            // Senza link di Filasette (streaming_link vuoto): si aggiunge poi dall'admin
            let (id,): (i32,) = sqlx::query_as(&format!(
                "INSERT INTO {} (numero_episodio, streaming_link, stagione_id, nome_episodio, thumbnail) VALUES ($1, '', $2, $3, NULL) RETURNING id",
                tables.episodes
            ))
            .bind(ep.numero_episodio)
            .bind(season_id)
            .bind(&name)
            .fetch_one(&state.pg)
            .await?;
            existing.push((id, ep.numero_episodio, name.clone(), None));
            created += 1;
        }
        let Some((id, _, current_name, current_thumb)) = existing.iter().find(|(_, n, ..)| *n == ep.numero_episodio) else { continue };
        if !name.is_empty() && name != *current_name {
            sqlx::query(&format!("UPDATE {} SET nome_episodio = $1 WHERE id = $2", tables.episodes))
                .bind(&name)
                .bind(id)
                .execute(&state.pg)
                .await?;
            renamed += 1;
        }
        let wants_thumb = current_thumb.as_deref().is_none_or(str::is_empty) || body.sostituisci_miniature;
        if let (Some(url), true) = (ep.miniatura_url.as_deref().filter(|u| !u.is_empty()), wants_thumb) {
            // Una miniatura che non si scarica non blocca le altre
            let bytes = match super::tmdb::download_image(&state, url, "miniatura_url").await {
                Ok(bytes) => bytes,
                Err(err) => {
                    tracing::warn!(error = %err, url, "miniatura non scaricata");
                    continue;
                }
            };
            let mut saved = Saved::default();
            let label = link_title(&titolo, season_number, ep.numero_episodio);
            let path = save_image(&state, &mut saved, bytes, images::THUMBNAIL, &label, "miniatura_url").await?;
            sqlx::query(&format!("UPDATE {} SET thumbnail = $1 WHERE id = $2", tables.episodes))
                .bind(&path)
                .bind(id)
                .execute(&state.pg)
                .await?;
            replaced.extend(current_thumb.clone());
            thumbs += 1;
        }
    }
    delete_managed(&state, replaced).await;
    if renamed > 0 || thumbs > 0 || created > 0 {
        touch_title(&state, kind, media_id).await?;
    }
    Ok(Json(json!({ "rinominati": renamed, "creati": created, "miniature": thumbs, "non_trovati": missing })))
}
