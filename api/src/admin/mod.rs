//! API dell'area admin (solo staff): titoli (crea, modifica, elimina), stagioni ed episodi,
//! con le immagini convertite in WebP.

mod episodes;
mod frames;
pub mod images;
mod stats;
mod titles;
pub mod tmdb;
mod users;

use std::collections::HashMap;

use axum::{
    extract::{DefaultBodyLimit, Multipart, Path, State},
    routing::{delete, get, post},
    Json, Router,
};
use chrono::Utc;
use serde::Serialize;
use serde_json::{json, Map, Value};

use crate::{
    auth::RequireStaff,
    catalog::kind::Kind,
    error::{AppError, AppResult},
    fmt,
    state::AppState,
    storage, streaming, util,
};
use images::Preset;

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/admin/generi/{kind}/", get(genres))
        .route("/admin/recenti/", get(recent))
        .route("/admin/stats/", get(stats::overview))
        .route("/admin/stats/live/", get(stats::live))
        .route("/stats/visita/", post(stats::visit))
        .route("/admin/{kind}/", get(titles::list).post(titles::create))
        .route("/admin/{kind}/{id}/", get(titles::detail).post(titles::update).delete(titles::remove))
        .route("/admin/{kind}/{id}/stagioni/", post(episodes::create_season))
        .route("/admin/{kind}/stagioni/{season_id}/", delete(episodes::delete_season))
        .route("/admin/{kind}/stagioni/{season_id}/episodi/", post(episodes::create_episode))
        .route("/admin/{kind}/stagioni/{season_id}/episodi/blocco/", post(episodes::bulk_episodes))
        .route("/admin/{kind}/stagioni/{season_id}/nomi/", post(episodes::rename_episodes))
        .route("/admin/{kind}/stagioni/{season_id}/miniature-video/", post(frames::from_video))
        .route("/admin/strumenti/ffmpeg/", get(frames::ffmpeg_status))
        .route("/admin/{kind}/episodi/{episode_id}/", post(episodes::update_episode).delete(episodes::delete_episode))
        // Video speciali degli anime (OVA, corti…), agganciati a una stagione
        .route("/admin/{kind}/stagioni/{season_id}/speciali/", post(episodes::create_special))
        .route("/admin/{kind}/speciali/{special_id}/", post(episodes::update_special).delete(episodes::delete_special))
        .route("/admin/tmdb/cerca/", get(tmdb::search))
        .route("/admin/tmdb/tv/{tmdb_id}/stagione/{numero}/", get(tmdb::season))
        .route("/admin/tmdb/{kind}/{tmdb_id}/", get(tmdb::details))
        .route("/admin/utenti/", get(users::list))
        .route("/admin/utenti/{id}/sospensione/", post(users::suspend).delete(users::unsuspend))
        .route("/admin/utenti/{id}/accesso/", post(users::set_access))
        .route("/admin/utenti/{id}/eliminazione/", get(users::deletion_preview))
        .route("/admin/utenti/{id}/elimina/", post(users::delete))
        .route("/admin/utenti/{id}/badge/", post(users::set_special))
        .route("/admin/utenti/{id}/sfondo-video/", delete(users::remove_video))
        // Poster + sfondo + logo + 12 screenshot da 20 MB al massimo
        .layer(DefaultBodyLimit::max(300 * 1024 * 1024))
}

fn kind_from(segment: &str) -> AppResult<Kind> {
    Kind::from_path(segment).ok_or(AppError::NotFound)
}

/// Solo anime e serie TV hanno stagioni ed episodi.
fn series_kind(segment: &str) -> AppResult<Kind> {
    match kind_from(segment)? {
        Kind::Film => Err(AppError::NotFound),
        kind => Ok(kind),
    }
}

#[derive(Debug, Serialize)]
struct GenreOut {
    id: i32,
    genere: String,
}

/// `GET /api/admin/generi/{kind}/`: generi disponibili per il tipo di contenuto.
async fn genres(State(state): State<AppState>, RequireStaff(_): RequireStaff, Path(segment): Path<String>) -> AppResult<Json<Vec<GenreOut>>> {
    let kind = kind_from(&segment)?;
    let (table, ..) = kind.genre_tables();
    let rows: Vec<(i32, String)> = sqlx::query_as(&format!("SELECT id, genere FROM {table} ORDER BY genere"))
        .fetch_all(&state.pg)
        .await?;
    Ok(Json(rows.into_iter().map(|(id, genere)| GenreOut { id, genere }).collect()))
}

/// Riga degli elenchi admin (ultimi inserimenti, ricerca).
#[derive(Debug, Serialize)]
pub struct TitleRow {
    kind: &'static str,
    id: i32,
    titolo: String,
    absolute_url: String,
    bozza: bool,
    immagine_poster: Option<String>,
    creato_in_data: Option<String>,
    aggiornato_in_data: Option<String>,
}

type TitleRowDb = (String, i32, String, Option<String>, bool, Option<String>, Option<chrono::DateTime<Utc>>, Option<chrono::DateTime<Utc>>);

fn title_row(state: &AppState, row: TitleRowDb) -> Option<TitleRow> {
    let (kind, id, titolo, slug, bozza, poster, created, updated) = row;
    let kind = Kind::from_path(&kind)?;
    Some(TitleRow {
        kind: kind.path(),
        id,
        titolo,
        absolute_url: kind.absolute_url(slug.as_deref().unwrap_or_default()),
        bozza,
        immagine_poster: fmt::media_url(&state.cfg.media_base_url, poster.as_deref()),
        creato_in_data: created.map(|d| fmt::datetime(d, state.cfg.timezone)),
        aggiornato_in_data: updated.map(|d| fmt::datetime(d, state.cfg.timezone)),
    })
}

/// `GET /api/admin/recenti/`: ultimi 30 titoli inseriti, bozze comprese.
async fn recent(State(state): State<AppState>, RequireStaff(_): RequireStaff) -> AppResult<Json<Vec<TitleRow>>> {
    let parts: Vec<String> = Kind::ALL
        .iter()
        .map(|k| {
            format!(
                "SELECT '{}' AS kind, id, titolo, slug, bozza, immagine_poster, creato_in_data, aggiornato_in_data FROM {}",
                k.path(),
                k.table()
            )
        })
        .collect();
    let sql = format!("{} ORDER BY creato_in_data DESC NULLS LAST, id DESC LIMIT 30", parts.join(" UNION ALL "));
    let rows: Vec<TitleRowDb> = sqlx::query_as(&sql).fetch_all(&state.pg).await?;
    Ok(Json(rows.into_iter().filter_map(|r| title_row(&state, r)).collect()))
}

// ---------- Strumenti condivisi ----------

/// Contenuto di un form multipart: campi di testo e file.
#[derive(Default)]
pub struct Upload {
    fields: HashMap<String, Vec<String>>,
    files: HashMap<String, Vec<Vec<u8>>>,
}

impl Upload {
    pub async fn read(mut multipart: Multipart) -> AppResult<Self> {
        let mut upload = Upload::default();
        while let Some(field) = multipart
            .next_field()
            .await
            .map_err(|e| AppError::BadRequest(format!("Form non valido: {e}")))?
        {
            let name = field.name().unwrap_or_default().to_string();
            if field.file_name().is_some() {
                let data = field.bytes().await.map_err(|e| AppError::BadRequest(format!("File non ricevuto: {e}")))?;
                if data.is_empty() {
                    continue;
                }
                if data.len() > images::MAX_UPLOAD_BYTES {
                    return Err(AppError::field(&name, "Il file supera i 20 MB."));
                }
                upload.files.entry(name).or_default().push(data.to_vec());
            } else {
                let text = field.text().await.map_err(|e| AppError::BadRequest(format!("Campo non leggibile: {e}")))?;
                upload.fields.entry(name).or_default().push(text);
            }
        }
        Ok(upload)
    }

    /// Valore di un campo di testo, senza spazi ai lati; `None` se vuoto.
    pub fn text(&self, name: &str) -> Option<String> {
        self.fields.get(name)?.first().map(|v| v.trim().to_string()).filter(|v| !v.is_empty())
    }

    /// Tutti i valori di un campo ripetibile (anche separati da virgole).
    pub fn values(&self, name: &str) -> Vec<String> {
        self.fields
            .get(name)
            .into_iter()
            .flatten()
            .flat_map(|v| v.split(','))
            .map(|v| v.trim().to_string())
            .filter(|v| !v.is_empty())
            .collect()
    }

    /// Il campo è stato inviato (anche vuoto)?
    pub fn has_field(&self, name: &str) -> bool {
        self.fields.contains_key(name)
    }

    pub fn flag(&self, name: &str) -> bool {
        self.text(name).is_some_and(|v| matches!(v.to_lowercase().as_str(), "1" | "true" | "on" | "si" | "sì"))
    }

    /// Primo file di un campo (lo toglie dall'upload).
    pub fn take_file(&mut self, name: &str) -> Option<Vec<u8>> {
        self.files.remove(name).and_then(|mut f| (!f.is_empty()).then(|| f.remove(0)))
    }

    pub fn take_files(&mut self, name: &str) -> Vec<Vec<u8>> {
        self.files.remove(name).unwrap_or_default()
    }

    pub fn file_count(&self, name: &str) -> usize {
        self.files.get(name).map_or(0, Vec::len)
    }
}

/// Raccoglie gli errori di validazione per campo, nel formato di DRF.
#[derive(Default)]
pub struct Errors(Map<String, Value>);

impl Errors {
    pub fn add(&mut self, field: &str, message: &str) {
        self.0.entry(field.to_string()).or_insert_with(|| json!([])).as_array_mut().unwrap().push(json!(message));
    }

    /// Testo facoltativo con lunghezza massima.
    pub fn optional(&mut self, upload: &Upload, field: &str, max: usize) -> Option<String> {
        let value = upload.text(field)?;
        if value.chars().count() > max {
            self.add(field, &format!("Massimo {max} caratteri."));
        }
        Some(value)
    }

    /// Link di un video: facoltativo, https, al massimo 255 caratteri.
    pub fn video_url(&mut self, upload: &Upload, field: &str) -> Option<String> {
        let value = self.optional(upload, field, 255)?;
        if !value.starts_with("https://") {
            self.add(field, "Il link del video deve iniziare con https://");
        }
        Some(value)
    }

    pub fn into_result(self) -> AppResult<()> {
        if self.0.is_empty() {
            Ok(())
        } else {
            Err(AppError::Fields(Value::Object(self.0)))
        }
    }
}

/// Numero intero obbligatorio (es. numero di stagione o di episodio).
pub fn parse_number(errors: &mut Errors, upload: &Upload, field: &str, min: i32, max: i32) -> i32 {
    match upload.text(field).map(|v| v.parse::<i32>()) {
        Some(Ok(n)) if (min..=max).contains(&n) => n,
        Some(_) => {
            errors.add(field, &format!("Inserisci un numero da {min} a {max}."));
            0
        }
        None => {
            errors.add(field, "Campo obbligatorio.");
            0
        }
    }
}

/// File e link creati durante una richiesta: se qualcosa va storto vengono annullati.
#[derive(Default)]
pub struct Saved {
    pub paths: Vec<String>,
    pub players: Vec<String>,
}

impl Saved {
    pub async fn rollback(&self, state: &AppState) {
        for path in &self.paths {
            storage::delete(state, path).await;
        }
        if let Err(err) = streaming::delete_links(state, &self.players).await {
            tracing::warn!(error = ?err, "link video non cancellati");
        }
    }
}

/// Converte in WebP e salva un'immagine; restituisce il percorso relativo.
pub async fn save_image(state: &AppState, saved: &mut Saved, bytes: Vec<u8>, preset: Preset, name: &str, field: &str) -> AppResult<String> {
    let webp = tokio::task::spawn_blocking(move || images::to_webp(&bytes, preset))
        .await
        .map_err(|e| AppError::Internal(e.into()))?
        .map_err(|e| AppError::field(field, e.to_string()))?;
    save_file(state, saved, webp, preset.folder, name, "webp", "image/webp").await
}

/// Salva un file così com'è (es. una GIF animata) con un nome unico; restituisce il percorso relativo.
pub async fn save_file(
    state: &AppState,
    saved: &mut Saved,
    bytes: Vec<u8>,
    folder: &str,
    name: &str,
    ext: &str,
    content_type: &str,
) -> AppResult<String> {
    let now = Utc::now().with_timezone(&state.cfg.timezone);
    let short: String = util::slugify(name).chars().take(40).collect();
    let short = if short.is_empty() { "immagine".to_string() } else { short };
    let path = format!(
        "{folder}/{}/{}-{}.{ext}",
        now.format("%Y/%m"),
        short.trim_end_matches('-'),
        util::random_alnum(6).to_lowercase()
    );
    storage::put(state, &path, bytes, content_type).await.map_err(AppError::Internal)?;
    saved.paths.push(path.clone());
    Ok(path)
}

/// Cancella dallo storage i file sostituiti o non più usati, solo se creati da questo backend.
pub async fn delete_managed(state: &AppState, paths: impl IntoIterator<Item = String>) {
    for path in paths.into_iter().filter(|p| images::is_managed(p)) {
        storage::delete(state, &path).await;
    }
}
