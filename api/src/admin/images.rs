//! Conversione delle immagini caricate in WebP, ridimensionate per l'uso che ne fa il sito.

use std::io::Cursor;

use anyhow::{anyhow, bail, Result};
use image::{imageops::FilterType, ImageReader, Limits};

/// Formato di destinazione per ogni tipo di immagine.
#[derive(Debug, Clone, Copy)]
pub struct Preset {
    pub max_width: u32,
    pub max_height: u32,
    /// Qualità WebP da 0 a 100
    pub quality: f32,
    /// Cartella nello storage
    pub folder: &'static str,
    /// true = ritaglia al centro per riempire esattamente le dimensioni (es. avatar quadrati)
    pub fill: bool,
}

pub const POSTER: Preset = Preset { max_width: 800, max_height: 1200, quality: 82.0, folder: "poster", fill: false };
pub const BACKGROUND: Preset = Preset { max_width: 1920, max_height: 1080, quality: 80.0, folder: "sfondi", fill: false };
pub const LOGO: Preset = Preset { max_width: 800, max_height: 400, quality: 90.0, folder: "loghi", fill: false };
pub const SCREENSHOT: Preset = Preset { max_width: 1920, max_height: 1080, quality: 80.0, folder: "screenshot", fill: false };
pub const THUMBNAIL: Preset = Preset { max_width: 640, max_height: 360, quality: 78.0, folder: "thumbnail", fill: false };

pub const AVATAR: Preset = Preset { max_width: 400, max_height: 400, quality: 85.0, folder: "avatar", fill: true };
pub const PROFILE_BACKGROUND: Preset = Preset { max_width: 1920, max_height: 1080, quality: 80.0, folder: "sfondi-profilo", fill: false };
pub const COMMENT: Preset = Preset { max_width: 1600, max_height: 1600, quality: 82.0, folder: "commenti", fill: false };

/// Cartelle create da questo backend: solo i file qui dentro vengono cancellati quando
/// un'immagine viene sostituita o un titolo eliminato (quelle importate restano intatte).
pub const MANAGED_FOLDERS: [&str; 9] = ["poster/", "sfondi/", "loghi/", "screenshot/", "thumbnail/", "avatar/", "sfondi-profilo/", "commenti/", "sfondi-video/"];

pub fn is_managed(path: &str) -> bool {
    MANAGED_FOLDERS.iter().any(|folder| path.starts_with(folder))
}

/// Massimo per singolo file caricato.
pub const MAX_UPLOAD_BYTES: usize = 20 * 1024 * 1024;

/// Decodifica (JPEG, PNG, GIF, WebP), ridimensiona se serve e codifica in WebP.
/// Lavoro pesante per la CPU: va eseguito con `spawn_blocking`.
pub fn to_webp(bytes: &[u8], preset: Preset) -> Result<Vec<u8>> {
    if bytes.len() > MAX_UPLOAD_BYTES {
        bail!("immagine troppo grande (massimo 20 MB)");
    }
    let mut reader = ImageReader::new(Cursor::new(bytes)).with_guessed_format()?;
    // Protezione dalle "bombe" di decompressione: niente immagini enormi in memoria
    let mut limits = Limits::default();
    limits.max_image_width = Some(12_000);
    limits.max_image_height = Some(12_000);
    limits.max_alloc = Some(512 * 1024 * 1024);
    reader.limits(limits);
    if reader.format().is_none() {
        bail!("formato non riconosciuto: usa JPG, PNG, GIF o WebP");
    }
    let image = reader.decode().map_err(|e| anyhow!("immagine non leggibile: {e}"))?;

    let image = if preset.fill {
        image.resize_to_fill(preset.max_width, preset.max_height, FilterType::Lanczos3)
    } else if image.width() > preset.max_width || image.height() > preset.max_height {
        image.resize(preset.max_width, preset.max_height, FilterType::Lanczos3)
    } else {
        image
    };
    let rgba = image.to_rgba8();
    let encoder = webp::Encoder::from_rgba(rgba.as_raw(), rgba.width(), rgba.height());
    Ok(encoder.encode(preset.quality).to_vec())
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{ImageFormat, Rgba, RgbaImage};

    fn png(width: u32, height: u32) -> Vec<u8> {
        let img = RgbaImage::from_pixel(width, height, Rgba([200, 30, 90, 255]));
        let mut out = Cursor::new(Vec::new());
        img.write_to(&mut out, ImageFormat::Png).unwrap();
        out.into_inner()
    }

    #[test]
    fn png_diventa_webp_ridimensionato() {
        let webp = to_webp(&png(3000, 1500), BACKGROUND).unwrap();
        assert_eq!(&webp[0..4], b"RIFF");
        assert_eq!(&webp[8..12], b"WEBP");
        let decoded = image::load_from_memory(&webp).unwrap();
        assert_eq!((decoded.width(), decoded.height()), (1920, 960));
    }

    #[test]
    fn immagine_piccola_non_ingrandita() {
        let decoded = image::load_from_memory(&to_webp(&png(300, 450), POSTER).unwrap()).unwrap();
        assert_eq!((decoded.width(), decoded.height()), (300, 450));
    }

    #[test]
    fn avatar_ritagliato_quadrato() {
        let decoded = image::load_from_memory(&to_webp(&png(1200, 600), AVATAR).unwrap()).unwrap();
        assert_eq!((decoded.width(), decoded.height()), (400, 400));
    }

    #[test]
    fn file_non_immagine_rifiutato() {
        assert!(to_webp(b"non sono un'immagine", POSTER).is_err());
    }
}

/// GIF animata? (più di un fotogramma): le GIF animate dei commenti restano GIF,
/// perché la conversione in WebP statico perderebbe l'animazione.
pub fn is_animated_gif(bytes: &[u8]) -> bool {
    if !(bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a")) {
        return false;
    }
    use image::AnimationDecoder;
    let Ok(decoder) = image::codecs::gif::GifDecoder::new(Cursor::new(bytes)) else { return false };
    decoder.into_frames().take(2).filter(Result::is_ok).count() > 1
}
