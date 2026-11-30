//! Versioni ridotte delle immagini per le card del sito: `GET /api/img/{larghezza}/{percorso}`.
//!
//! Le locandine originali pesano anche 1-2 MB; nelle card ne servono 200-400 pixel. Qui l'immagine
//! viene presa dallo storage, rimpicciolita, convertita in WebP e salvata su
//! disco: dalla seconda richiesta in poi è solo una lettura di file. Il browser la tiene in cache
//! per un anno (stesso URL = stessa immagine).

use std::{io::Cursor, path::PathBuf, sync::OnceLock, time::Duration};

use axum::{
    body::Body,
    extract::{Path, State},
    http::{header, HeaderValue, StatusCode},
    response::{IntoResponse, Redirect, Response},
};
use image::{imageops::FilterType, ImageReader, Limits};
use tokio::sync::Semaphore;

use crate::{config::StorageConfig, state::AppState};

/// Larghezze disponibili: la richiesta viene arrotondata alla prima uguale o maggiore,
/// così le varianti in cache restano poche.
pub const WIDTHS: [u32; 6] = [160, 240, 360, 480, 720, 1080];
const QUALITY: f32 = 76.0;
const MAX_SOURCE_BYTES: usize = 25 * 1024 * 1024;
pub const EXTENSIONS: [&str; 6] = ["jpg", "jpeg", "png", "webp", "gif", "jfif"];

/// Conversioni in contemporanea: il resto aspetta (la CPU serve anche alle API).
fn permits() -> &'static Semaphore {
    static SEM: OnceLock<Semaphore> = OnceLock::new();
    SEM.get_or_init(|| Semaphore::new(4))
}

fn snap_width(requested: u32) -> u32 {
    WIDTHS.iter().copied().find(|w| *w >= requested).unwrap_or(WIDTHS[WIDTHS.len() - 1])
}

/// Percorso relativo sicuro (niente `..`, niente assoluti) con un'estensione d'immagine.
fn valid_path(path: &str) -> Option<String> {
    let path = path.trim_start_matches('/');
    if path.is_empty() || path.len() > 400 || path.contains('\\') || path.split('/').any(|s| s.is_empty() || s == "." || s == "..") {
        return None;
    }
    let ext = path.rsplit_once('.')?.1.to_ascii_lowercase();
    EXTENSIONS.contains(&ext.as_str()).then(|| path.to_string())
}

fn cache_file(state: &AppState, width: u32, path: &str) -> PathBuf {
    state.cfg.thumb_cache_dir.join(width.to_string()).join(format!("{path}.webp"))
}

/// Cancella le versioni ridotte di un'immagine: va fatto quando l'originale viene cancellato,
/// altrimenti restano sul disco per sempre.
pub async fn forget(state: &AppState, path: &str) {
    let Some(path) = valid_path(path) else { return };
    for width in WIDTHS {
        let _ = tokio::fs::remove_file(cache_file(state, width, &path)).await;
    }
}

fn image_response(bytes: Vec<u8>) -> Response {
    let mut response = Response::new(Body::from(bytes));
    let headers = response.headers_mut();
    headers.insert(header::CONTENT_TYPE, HeaderValue::from_static("image/webp"));
    headers.insert(header::CACHE_CONTROL, HeaderValue::from_static("public, max-age=31536000, immutable"));
    response
}

/// URL pubblico dell'originale (per il ripiego se la conversione non riesce).
fn original_url(state: &AppState, path: &str) -> String {
    format!("{}{}", state.cfg.media_base_url, path)
}

/// Legge l'originale: storage locale o la pull zone Bunny.
async fn load_original(state: &AppState, path: &str) -> Option<Vec<u8>> {
    let remote = match &state.cfg.storage {
        StorageConfig::Local { root } => return tokio::fs::read(root.join(path)).await.ok(),
        StorageConfig::Bunny { .. } => original_url(state, path),
    };
    let response = state.http.get(&remote).timeout(Duration::from_secs(20)).send().await.ok()?;
    if !response.status().is_success() {
        return None;
    }
    if response.content_length().is_some_and(|len| len as usize > MAX_SOURCE_BYTES) {
        return None;
    }
    let bytes = response.bytes().await.ok()?;
    (bytes.len() <= MAX_SOURCE_BYTES).then(|| bytes.to_vec())
}

/// Rimpicciolisce (mai ingrandisce) alla larghezza indicata e codifica in WebP.
fn resize_to_webp(bytes: &[u8], width: u32) -> anyhow::Result<Vec<u8>> {
    let mut reader = ImageReader::new(Cursor::new(bytes)).with_guessed_format()?;
    let mut limits = Limits::default();
    limits.max_image_width = Some(12_000);
    limits.max_image_height = Some(12_000);
    limits.max_alloc = Some(512 * 1024 * 1024);
    reader.limits(limits);
    let image = reader.decode()?;
    let image = if image.width() > width {
        let height = ((image.height() as f64) * (width as f64) / (image.width() as f64)).round().max(1.0) as u32;
        // Triangle: quasi come Lanczos a queste dimensioni, ma molto più veloce
        image.resize_exact(width, height, FilterType::Triangle)
    } else {
        image
    };
    let rgba = image.to_rgba8();
    Ok(webp::Encoder::from_rgba(rgba.as_raw(), rgba.width(), rgba.height()).encode(QUALITY).to_vec())
}

/// `GET /api/img/{width}/{*path}`
pub async fn image(State(state): State<AppState>, Path((width, path)): Path<(u32, String)>) -> Response {
    let Some(path) = valid_path(&path) else { return StatusCode::NOT_FOUND.into_response() };
    let width = snap_width(width.max(1));
    let file = cache_file(&state, width, &path);
    if let Ok(bytes) = tokio::fs::read(&file).await {
        return image_response(bytes);
    }

    let Some(original) = load_original(&state, &path).await else { return StatusCode::NOT_FOUND.into_response() };
    let Ok(_permit) = permits().acquire().await else { return StatusCode::SERVICE_UNAVAILABLE.into_response() };
    // Nel frattempo un'altra richiesta potrebbe averla già preparata
    if let Ok(bytes) = tokio::fs::read(&file).await {
        return image_response(bytes);
    }
    let converted = tokio::task::spawn_blocking(move || resize_to_webp(&original, width)).await;
    let bytes = match converted {
        Ok(Ok(bytes)) => bytes,
        // Immagine che non si riesce a leggere: si manda l'originale, la card resta comunque piena
        _ => return Redirect::temporary(&original_url(&state, &path)).into_response(),
    };

    // Scrittura atomica: chi legge non vede mai un file a metà
    if let Some(dir) = file.parent() {
        if tokio::fs::create_dir_all(dir).await.is_ok() {
            let tmp = file.with_extension(format!("tmp{}", std::process::id()));
            if tokio::fs::write(&tmp, &bytes).await.is_ok() && tokio::fs::rename(&tmp, &file).await.is_err() {
                let _ = tokio::fs::remove_file(&tmp).await;
            }
        }
    }
    image_response(bytes)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn larghezze_arrotondate() {
        assert_eq!(snap_width(100), 160);
        assert_eq!(snap_width(240), 240);
        assert_eq!(snap_width(300), 360);
        assert_eq!(snap_width(5000), 1080);
    }

    #[test]
    fn percorsi_sicuri() {
        assert_eq!(valid_path("poster/a b.jpg").as_deref(), Some("poster/a b.jpg"));
        assert_eq!(valid_path("/x.PNG").as_deref(), Some("x.PNG"));
        assert!(valid_path("../etc/passwd.jpg").is_none());
        assert!(valid_path("a//b.jpg").is_none());
        assert!(valid_path("video.mp4").is_none());
        assert!(valid_path("senza-estensione").is_none());
    }

    #[test]
    fn rimpicciolisce_in_webp() {
        let mut png = Vec::new();
        image::RgbaImage::from_pixel(1000, 1500, image::Rgba([200, 10, 10, 255]))
            .write_to(&mut Cursor::new(&mut png), image::ImageFormat::Png)
            .unwrap();
        let webp = resize_to_webp(&png, 360).unwrap();
        let decoded = image::load_from_memory(&webp).unwrap();
        assert_eq!((decoded.width(), decoded.height()), (360, 540));
        // Le piccole non vengono ingrandite
        let small = image::load_from_memory(&resize_to_webp(&png, 1080).unwrap()).unwrap();
        assert_eq!(small.width(), 1000);
    }
}
