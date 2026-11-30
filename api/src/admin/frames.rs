//! Miniature degli episodi prese dal video: un fotogramma estratto con ffmpeg.
//!
//! Serve quando TMDB non ha le immagini (o ha meno episodi, come per molti anime). Il video è il
//! link di Filasette dell'episodio.
//! Il fotogramma si prende dopo la sigla (`secondo`, predefinito 150 s) e diventa una WebP come le
//! altre miniature. Serve ffmpeg sul server (`FFMPEG_PATH`, predefinito `ffmpeg`).

use std::{process::Stdio, time::Duration};

use axum::{
    extract::{Path, State},
    Json,
};
use serde::{Deserialize, Serialize};
use tokio::process::Command;

use super::{delete_managed, images, save_image, series_kind, Saved};
use crate::{
    auth::RequireStaff,
    cache,
    error::{AppError, AppResult},
    state::AppState,
    streaming,
};

/// Episodi per richiesta: ogni fotogramma può richiedere qualche secondo
const MAX_EPISODES: usize = 8;
/// Tempo massimo di ffmpeg per un episodio
const FFMPEG_TIMEOUT: Duration = Duration::from_secs(40);
const DEFAULT_SECOND: u32 = 150;

#[derive(Debug, Deserialize)]
pub struct FramesBody {
    /// Numeri degli episodi della stagione
    episodi: Vec<i32>,
    /// true = sostituisce anche le miniature già presenti
    #[serde(default)]
    sostituisci: bool,
    /// Secondo del video da cui prendere il fotogramma
    #[serde(default)]
    secondo: Option<u32>,
}

#[derive(Debug, Serialize)]
pub struct FrameError {
    numero: i32,
    messaggio: String,
}

#[derive(Debug, Serialize)]
pub struct FramesOut {
    miniature: usize,
    /// Episodi saltati perché avevano già una miniatura
    saltati: usize,
    errori: Vec<FrameError>,
}

/// Programma ffmpeg da usare: `FFMPEG_PATH` oppure `ffmpeg` (cercato nel PATH).
fn ffmpeg_program() -> String {
    std::env::var("FFMPEG_PATH").ok().map(|p| p.trim().to_string()).filter(|p| !p.is_empty()).unwrap_or_else(|| "ffmpeg".into())
}

/// Prima riga di `ffmpeg -version`, es. "ffmpeg version 6.1.1-3ubuntu5 Copyright (c) …" → "6.1.1-3ubuntu5".
fn version_from(output: &str) -> Option<String> {
    let line = output.lines().next()?.trim();
    let rest = line.strip_prefix("ffmpeg version ")?;
    rest.split_whitespace().next().map(str::to_string)
}

#[derive(Debug, Serialize)]
pub struct FfmpegStatus {
    /// ffmpeg si avvia e risponde
    installato: bool,
    /// Programma usato (`FFMPEG_PATH` o "ffmpeg")
    programma: String,
    /// Versione letta da `ffmpeg -version`
    versione: Option<String>,
    errore: Option<String>,
}

/// `GET /api/admin/strumenti/ffmpeg/`: ffmpeg è installato? Serve alle miniature prese dal video.
pub async fn ffmpeg_status(RequireStaff(_): RequireStaff) -> AppResult<axum::Json<FfmpegStatus>> {
    let programma = ffmpeg_program();
    let mut command = Command::new(&programma);
    command.args(["-hide_banner", "-version"]).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped()).kill_on_drop(true);
    let result = match command.spawn() {
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Err("ffmpeg non è installato sul server (o FFMPEG_PATH è sbagliato).".to_string()),
        Err(e) => Err(format!("ffmpeg non si avvia: {e}")),
        Ok(child) => match tokio::time::timeout(Duration::from_secs(5), child.wait_with_output()).await {
            Err(_) => Err("ffmpeg non ha risposto in 5 secondi.".to_string()),
            Ok(Err(e)) => Err(format!("ffmpeg: {e}")),
            Ok(Ok(output)) if output.status.success() => Ok(version_from(&String::from_utf8_lossy(&output.stdout))),
            Ok(Ok(output)) => Err(format!("ffmpeg risponde con un errore ({})", output.status)),
        },
    };
    Ok(axum::Json(match result {
        Ok(versione) => FfmpegStatus { installato: true, programma, versione, errore: None },
        Err(errore) => FfmpegStatus { installato: false, programma, versione: None, errore: Some(errore) },
    }))
}

/// Un pezzo di una playlist HLS: inizio e durata (secondi), indirizzo e byte-range facoltativo
/// (lunghezza, posizione) quando i pezzi stanno tutti in un file unico.
#[derive(Debug, Clone, PartialEq)]
struct Segment {
    start: f64,
    duration: f64,
    uri: String,
    range: Option<(u64, u64)>,
}

#[derive(Debug, Default, PartialEq)]
struct Playlist {
    /// Intestazione dei video fMP4 (`#EXT-X-MAP`), con il suo byte-range
    init: Option<(String, Option<(u64, u64)>)>,
    segments: Vec<Segment>,
    /// Playlist "master": la prima variante da aprire al posto di questa
    variant: Option<String>,
}

/// "5145185@1388" → (5145185, 1388); senza "@" il pezzo segue il precedente (`next`).
fn byte_range(value: &str, next: u64) -> Option<(u64, u64)> {
    let mut parts = value.trim().trim_matches('"').split('@');
    let len = parts.next()?.trim().parse().ok()?;
    let offset = match parts.next() {
        Some(o) => o.trim().parse().ok()?,
        None => next,
    };
    Some((len, offset))
}

fn parse_playlist(text: &str) -> Playlist {
    let mut out = Playlist::default();
    let mut start = 0.0;
    let mut duration: Option<f64> = None;
    let mut range: Option<(u64, u64)> = None;
    let mut next_offset = 0;
    let mut variant_next = false;
    for line in text.lines().map(str::trim).filter(|l| !l.is_empty()) {
        if line.starts_with("#EXT-X-STREAM-INF") {
            // La riga dopo è l'indirizzo di una variante, non un pezzo di video
            variant_next = true;
        } else if let Some(rest) = line.strip_prefix("#EXT-X-MAP:") {
            let uri = rest.split("URI=\"").nth(1).and_then(|r| r.split('"').next()).unwrap_or_default().to_string();
            let map_range = rest.split("BYTERANGE=\"").nth(1).and_then(|r| r.split('"').next()).and_then(|r| byte_range(r, 0));
            if !uri.is_empty() {
                out.init = Some((uri, map_range));
            }
        } else if let Some(rest) = line.strip_prefix("#EXTINF:") {
            duration = rest.split(',').next().and_then(|d| d.trim().parse().ok());
        } else if let Some(rest) = line.strip_prefix("#EXT-X-BYTERANGE:") {
            range = byte_range(rest, next_offset);
        } else if !line.starts_with('#') {
            if variant_next {
                // Si tiene la prima variante (di solito la qualità di partenza)
                out.variant.get_or_insert_with(|| line.to_string());
                variant_next = false;
                continue;
            }
            let d = duration.take().unwrap_or(0.0);
            if let Some((len, offset)) = range {
                next_offset = offset + len;
            }
            out.segments.push(Segment { start, duration: d, uri: line.to_string(), range: range.take() });
            start += d;
        }
    }
    out
}

/// Il pezzo che contiene il secondo chiesto; se il video è più corto, uno verso un quinto della durata.
fn segment_at(segments: &[Segment], second: f64) -> Option<&Segment> {
    let total: f64 = segments.iter().map(|s| s.duration).sum();
    let wanted = if second < total { second } else { total * 0.2 };
    segments.iter().find(|s| s.start <= wanted && wanted < s.start + s.duration).or_else(|| segments.first())
}

/// Pezzi oltre questa misura non si scaricano (un pezzo normale è di pochi MB)
const MAX_SEGMENT_BYTES: u64 = 40 * 1024 * 1024;
/// Alcuni server video rifiutano le richieste senza user agent
const VIDEO_USER_AGENT: &str = "Mozilla/5.0 (compatible; Filasette)";

async fn download(state: &AppState, url: &reqwest::Url, range: Option<(u64, u64)>) -> Result<Vec<u8>, String> {
    if range.is_some_and(|(len, _)| len > MAX_SEGMENT_BYTES) {
        return Err("pezzo del video troppo grande".into());
    }
    let mut request = state.http.get(url.clone()).header(reqwest::header::USER_AGENT, VIDEO_USER_AGENT);
    if let Some((len, offset)) = range {
        request = request.header(reqwest::header::RANGE, format!("bytes={offset}-{}", offset + len.saturating_sub(1)));
    }
    let response = request.send().await.map_err(|e| format!("video non raggiungibile ({e})"))?;
    let status = response.status();
    if !status.is_success() {
        return Err(format!("video non leggibile (risponde {})", status.as_u16()));
    }
    let bytes = response.bytes().await.map_err(|e| format!("video interrotto ({e})"))?;
    // Server che ignora il Range e manda tutto il file: si prende solo il pezzo
    match range {
        Some((len, offset)) if status == reqwest::StatusCode::OK && bytes.len() as u64 > len => {
            let start = offset as usize;
            let end = (offset + len) as usize;
            bytes.get(start..end.min(bytes.len())).map(<[u8]>::to_vec).ok_or_else(|| "byte-range fuori dal file".to_string())
        }
        _ => Ok(bytes.to_vec()),
    }
}

/// Fotogramma da una playlist HLS: si scaricano solo l'intestazione e il pezzo che contiene il
/// secondo chiesto (pochi MB), e ffmpeg lavora su quelli. Molto più veloce di dare a ffmpeg tutta la
/// playlist, e funziona anche con i video fMP4 in un file unico a byte-range, che ffmpeg legge male.
async fn hls_frame(state: &AppState, url: &str, second: u32) -> Result<Option<Vec<u8>>, String> {
    let mut playlist_url = reqwest::Url::parse(url).map_err(|_| "link del video non valido".to_string())?;
    let mut playlist = parse_playlist(&String::from_utf8_lossy(&download(state, &playlist_url, None).await?));
    if playlist.segments.is_empty() {
        if let Some(variant) = playlist.variant.clone() {
            playlist_url = playlist_url.join(&variant).map_err(|_| "variante della playlist non valida".to_string())?;
            playlist = parse_playlist(&String::from_utf8_lossy(&download(state, &playlist_url, None).await?));
        }
    }
    let Some(segment) = segment_at(&playlist.segments, f64::from(second)) else {
        return Err("playlist del video senza pezzi".into());
    };
    let mut bytes = Vec::new();
    if let Some((uri, range)) = &playlist.init {
        let init_url = playlist_url.join(uri).map_err(|_| "intestazione del video non valida".to_string())?;
        bytes.extend(download(state, &init_url, *range).await?);
    }
    let segment_url = playlist_url.join(&segment.uri).map_err(|_| "pezzo del video non valido".to_string())?;
    bytes.extend(download(state, &segment_url, segment.range).await?);
    frame_from_bytes(bytes).await
}

/// ffmpeg su un pezzo di video già scaricato (passato da stdin): il primo fotogramma.
async fn frame_from_bytes(bytes: Vec<u8>) -> Result<Option<Vec<u8>>, String> {
    use tokio::io::AsyncWriteExt;
    let mut command = Command::new(ffmpeg_program());
    command
        .args(["-hide_banner", "-loglevel", "error", "-i", "pipe:0"])
        // Tra i primi 60 fotogrammi del pezzo il più rappresentativo (niente schermate di passaggio)
        .args(["-frames:v", "1", "-vf", "thumbnail=60,scale=640:-2", "-f", "image2pipe", "-vcodec", "mjpeg", "pipe:1"])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    let mut child = command.spawn().map_err(|e| {
        if e.kind() == std::io::ErrorKind::NotFound {
            "ffmpeg non è installato sul server (o FFMPEG_PATH è sbagliato)".to_string()
        } else {
            format!("ffmpeg non avviato: {e}")
        }
    })?;
    // Si scrive da un'altra attività: ffmpeg legge e scrive insieme, altrimenti si bloccherebbe
    if let Some(mut stdin) = child.stdin.take() {
        tokio::spawn(async move {
            let _ = stdin.write_all(&bytes).await;
        });
    }
    let output = tokio::time::timeout(Duration::from_secs(20), child.wait_with_output())
        .await
        .map_err(|_| "ffmpeg non ha risposto in tempo".to_string())?
        .map_err(|e| format!("ffmpeg: {e}"))?;
    if !output.stdout.is_empty() {
        return Ok(Some(output.stdout));
    }
    let detail = String::from_utf8_lossy(&output.stderr);
    let detail = detail.lines().last().unwrap_or("nessun fotogramma").trim().to_string();
    Err(format!("pezzo del video non leggibile ({})", detail.chars().take(160).collect::<String>()))
}

/// Un fotogramma JPEG del video al secondo indicato (`None` se il video è più corto).
async fn grab_frame(url: &str, second: u32) -> Result<Option<Vec<u8>>, String> {
    let mut command = Command::new(ffmpeg_program());
    command
        .args(["-hide_banner", "-loglevel", "error", "-nostdin"])
        // Solo protocolli di rete: niente file locali anche se il link fosse strano
        .args(["-protocol_whitelist", "https,http,tls,tcp,crypto,hls"])
        .args(["-ss", &second.to_string(), "-i", url])
        .args(["-frames:v", "1", "-vf", "scale=640:-2", "-f", "image2pipe", "-vcodec", "mjpeg", "pipe:1"])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    let child = command.spawn().map_err(|e| {
        if e.kind() == std::io::ErrorKind::NotFound {
            "ffmpeg non è installato sul server (o FFMPEG_PATH è sbagliato)".to_string()
        } else {
            format!("ffmpeg non avviato: {e}")
        }
    })?;
    let output = tokio::time::timeout(FFMPEG_TIMEOUT, child.wait_with_output())
        .await
        .map_err(|_| "il video non ha risposto in tempo".to_string())?
        .map_err(|e| format!("ffmpeg: {e}"))?;
    if !output.stdout.is_empty() {
        return Ok(Some(output.stdout));
    }
    if output.status.success() {
        // Nessun fotogramma a quel punto: il video è più corto
        return Ok(None);
    }
    let detail = String::from_utf8_lossy(&output.stderr);
    let detail = detail.lines().last().unwrap_or("errore sconosciuto").trim();
    Err(format!("video non leggibile ({})", detail.chars().take(160).collect::<String>()))
}

/// `POST /api/admin/{kind}/stagioni/{season_id}/miniature-video/` `{episodi, sostituisci?, secondo?}`
pub async fn from_video(
    State(state): State<AppState>,
    RequireStaff(_): RequireStaff,
    Path((segment, season_id)): Path<(String, i32)>,
    Json(body): Json<FramesBody>,
) -> AppResult<Json<FramesOut>> {
    let kind = series_kind(&segment)?;
    let tables = kind.season_tables().ok_or(AppError::NotFound)?;
    if body.episodi.is_empty() || body.episodi.len() > MAX_EPISODES {
        return Err(AppError::field("episodi", format!("Da 1 a {MAX_EPISODES} episodi per volta.")));
    }
    let second = body.secondo.unwrap_or(DEFAULT_SECOND).min(6 * 3600);
    let sql = format!(
        "SELECT s.{fk}, s.numero_stagione, m.titolo FROM {seasons} s JOIN {media} m ON m.id = s.{fk} WHERE s.id = $1",
        fk = tables.season_fk,
        seasons = tables.seasons,
        media = kind.table()
    );
    let (media_id, season_number, titolo): (i32, i32, String) = sqlx::query_as(&sql).bind(season_id).fetch_optional(&state.pg).await?.ok_or(AppError::NotFound)?;

    let rows: Vec<(i32, i32, String, Option<String>)> = sqlx::query_as(&format!(
        "SELECT id, numero_episodio, streaming_link, thumbnail FROM {} WHERE stagione_id = $1 AND numero_episodio = ANY($2)",
        tables.episodes
    ))
    .bind(season_id)
    .bind(&body.episodi)
    .fetch_all(&state.pg)
    .await?;
    let players: Vec<&str> = rows.iter().map(|r| r.2.as_str()).collect();
    let lord = streaming::raw_links_for(&state, &players).await?;

    let mut out = FramesOut { miniature: 0, saltati: 0, errori: Vec::new() };
    let mut replaced = Vec::new();
    for numero in &body.episodi {
        let Some((id, _, player, current)) = rows.iter().find(|r| r.1 == *numero) else {
            out.errori.push(FrameError { numero: *numero, messaggio: "episodio non trovato".into() });
            continue;
        };
        if current.as_deref().is_some_and(|c| !c.is_empty()) && !body.sostituisci {
            out.saltati += 1;
            continue;
        }
        // Il video di Filasette dell'episodio
        let urls: Vec<String> = lord.get(player.as_str()).cloned().into_iter().collect();
        if urls.is_empty() {
            out.errori.push(FrameError { numero: *numero, messaggio: "nessun video".into() });
            continue;
        }
        let mut frame = Ok(None);
        for url in &urls {
            // HLS: solo il pezzo che serve (veloce); se non riesce, ffmpeg su tutto il video
            if url.to_ascii_lowercase().contains(".m3u8") {
                frame = hls_frame(&state, url, second).await;
                if matches!(frame, Ok(Some(_))) || matches!(&frame, Err(m) if m.contains("non è installato")) {
                    break;
                }
                tracing::debug!(url, errore = ?frame, "fotogramma dal pezzo HLS non riuscito: provo con tutto il video");
            }
            // Se il video è più corto del secondo scelto, si riprova verso l'inizio
            frame = grab_frame(url, second).await;
            if matches!(frame, Ok(None)) && second > 10 {
                frame = grab_frame(url, 10).await;
            }
            if matches!(frame, Ok(Some(_))) || matches!(&frame, Err(m) if m.contains("non è installato")) {
                break;
            }
        }
        let bytes = match frame {
            Ok(Some(bytes)) => bytes,
            Ok(None) => {
                out.errori.push(FrameError { numero: *numero, messaggio: "nessun fotogramma".into() });
                continue;
            }
            Err(message) => {
                let stop = message.contains("non è installato");
                out.errori.push(FrameError { numero: *numero, messaggio: message });
                // Senza ffmpeg è inutile provare gli altri episodi
                if stop {
                    break;
                }
                continue;
            }
        };
        let mut saved = Saved::default();
        let label = format!("{titolo} S{season_number:02}E{numero:02}");
        let path = save_image(&state, &mut saved, bytes, images::THUMBNAIL, &label, "miniatura").await?;
        sqlx::query(&format!("UPDATE {} SET thumbnail = $1 WHERE id = $2", tables.episodes))
            .bind(&path)
            .bind(id)
            .execute(&state.pg)
            .await?;
        replaced.extend(current.clone().filter(|c| !c.is_empty()));
        out.miniature += 1;
    }
    delete_managed(&state, replaced).await;
    if out.miniature > 0 {
        sqlx::query(&format!("UPDATE {} SET aggiornato_in_data = now() WHERE id = $1", kind.table()))
            .bind(media_id)
            .execute(&state.pg)
            .await?;
        cache::invalidate_catalog(&state).await;
    }
    Ok(Json(out))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn playlist_fmp4_a_byte_range() {
        let text = "#EXTM3U\n#EXT-X-VERSION:7\n#EXT-X-TARGETDURATION:14\n#EXT-X-MAP:URI=\"Panty & Stocking S01E01.m4s\",BYTERANGE=\"1388@0\"\n#EXTINF:7.75,\n#EXT-X-BYTERANGE:5145185@1388\nPanty & Stocking S01E01.m4s\n#EXTINF:4.25,\n#EXT-X-BYTERANGE:2301153\nPanty & Stocking S01E01.m4s\n#EXT-X-ENDLIST\n";
        let p = parse_playlist(text);
        assert_eq!(p.init, Some(("Panty & Stocking S01E01.m4s".to_string(), Some((1388, 0)))));
        assert_eq!(p.segments.len(), 2);
        // Il secondo pezzo senza "@" segue il primo
        assert_eq!(p.segments[1].range, Some((2301153, 5146573)));
        assert_eq!(segment_at(&p.segments, 9.0).map(|s| s.start), Some(7.75));
        // Video più corto del secondo chiesto: un pezzo verso l'inizio
        assert_eq!(segment_at(&p.segments, 150.0).map(|s| s.start), Some(0.0));
    }

    #[test]
    fn playlist_master_e_ts() {
        let master = "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=800000\nlow/index.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=3000000\nhigh/index.m3u8\n";
        let p = parse_playlist(master);
        assert_eq!(p.variant.as_deref(), Some("low/index.m3u8"));
        assert!(p.segments.is_empty());
        let ts = parse_playlist("#EXTM3U\n#EXTINF:10,\nseg0.ts\n#EXTINF:10,\nseg1.ts\n");
        assert_eq!(ts.init, None);
        assert_eq!(segment_at(&ts.segments, 15.0).map(|s| s.uri.as_str()), Some("seg1.ts"));
    }

    #[test]
    fn versione_di_ffmpeg() {
        assert_eq!(version_from("ffmpeg version 6.1.1-3ubuntu5 Copyright (c) 2000-2023 the FFmpeg developers\nbuilt with gcc").as_deref(), Some("6.1.1-3ubuntu5"));
        assert_eq!(version_from("ffmpeg version 2024-04-07-git-2d33d6bfcc-full_build-www.gyan.dev Copyright").as_deref(), Some("2024-04-07-git-2d33d6bfcc-full_build-www.gyan.dev"));
        assert_eq!(version_from("qualcos'altro"), None);
    }
}
