//! Import da TheMovieDB: ricerca, scheda già compilata per il form dell'admin, episodi di una
//! stagione. Le risposte di TMDB restano in Redis per un giorno.

use axum::{
    extract::{Path, Query, State},
    Json,
};
use redis::AsyncCommands;
use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::{kind_from, Upload};
use crate::{
    auth::RequireStaff,
    catalog::kind::Kind,
    error::{AppError, AppResult},
    state::AppState,
};

const API: &str = "https://api.themoviedb.org/3";
/// Solo le immagini di TMDB possono essere scaricate dal server (niente URL arbitrari).
pub const IMAGE_BASE: &str = "https://image.tmdb.org/t/p/";
const CACHE_SECS: u64 = 24 * 60 * 60;
const MAX_SCREENSHOTS: usize = 6;
/// Poster proposti nel form tra cui scegliere
const MAX_POSTERS: usize = 40;

fn image(size: &str, path: Option<&str>) -> Option<String> {
    let path = path.filter(|p| p.starts_with('/'))?;
    Some(format!("{IMAGE_BASE}{size}{path}"))
}

/// Endpoint di TMDB per il tipo di contenuto: i film sono `movie`, anime e serie `tv`.
fn media_type(kind: Kind) -> &'static str {
    match kind {
        Kind::Film => "movie",
        _ => "tv",
    }
}

/// GET su TMDB con cache in Redis.
async fn get(state: &AppState, path: &str, query: &[(&str, &str)]) -> AppResult<Value> {
    let token = state
        .cfg
        .tmdb_token
        .as_deref()
        .ok_or_else(|| AppError::BadRequest("Import da TMDB non configurato: manca TMDB_API_TOKEN nel .env dell'API.".into()))?;
    let qs: Vec<String> = query.iter().map(|(k, v)| format!("{k}={v}")).collect();
    let cache_key = format!("lc:tmdb:{path}?{}", qs.join("&"));
    let mut redis = state.redis.clone();
    if let Ok(Some(cached)) = redis.get::<_, Option<String>>(&cache_key).await {
        if let Ok(value) = serde_json::from_str(&cached) {
            return Ok(value);
        }
    }
    let response = state
        .http
        .get(format!("{API}{path}"))
        .bearer_auth(token)
        .query(query)
        .send()
        .await
        .map_err(|e| AppError::Internal(anyhow::anyhow!("TMDB non raggiungibile: {e}")))?;
    match response.status().as_u16() {
        200 => {}
        404 => return Err(AppError::NotFound),
        401 => return Err(AppError::BadRequest("TMDB ha rifiutato il token: controlla TMDB_API_TOKEN.".into())),
        429 => return Err(AppError::TooManyRequests),
        status => return Err(AppError::Internal(anyhow::anyhow!("TMDB ha risposto {status}"))),
    }
    let value: Value = response.json().await.map_err(|e| AppError::Internal(anyhow::anyhow!("risposta di TMDB non valida: {e}")))?;
    if let Ok(text) = serde_json::to_string(&value) {
        let _: Result<(), _> = redis.set_ex(&cache_key, text, CACHE_SECS).await;
    }
    Ok(value)
}

fn text(value: &Value, key: &str) -> Option<String> {
    value.get(key)?.as_str().map(str::trim).filter(|s| !s.is_empty()).map(String::from)
}

fn year(value: &Value) -> Option<String> {
    text(value, "release_date").or_else(|| text(value, "first_air_date")).map(|d| d.chars().take(4).collect())
}

// ---------- Ricerca ----------

#[derive(Debug, Deserialize)]
pub struct SearchQuery {
    tipo: String,
    q: String,
}

#[derive(Debug, Serialize)]
pub struct SearchResult {
    tmdb_id: i64,
    titolo: String,
    titolo_originale: Option<String>,
    anno: Option<String>,
    poster: Option<String>,
    descrizione: String,
    animazione: bool,
}

/// `GET /api/admin/tmdb/cerca/?tipo=film|anime|serietv&q=...`
pub async fn search(State(state): State<AppState>, RequireStaff(_): RequireStaff, Query(query): Query<SearchQuery>) -> AppResult<Json<Vec<SearchResult>>> {
    let kind = kind_from(&query.tipo)?;
    let q = query.q.trim();
    if q.is_empty() {
        return Ok(Json(Vec::new()));
    }
    let data = get(&state, &format!("/search/{}", media_type(kind)), &[("query", q), ("language", "it-IT"), ("include_adult", "false")]).await?;
    let mut results: Vec<SearchResult> = data["results"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|r| {
            let titolo = text(r, "title").or_else(|| text(r, "name"))?;
            let originale = text(r, "original_title").or_else(|| text(r, "original_name")).filter(|o| *o != titolo);
            let descrizione: String = text(r, "overview").unwrap_or_default().chars().take(220).collect();
            Some(SearchResult {
                tmdb_id: r["id"].as_i64()?,
                titolo,
                titolo_originale: originale,
                anno: year(r),
                poster: image("w185", r["poster_path"].as_str()),
                descrizione,
                animazione: r["genre_ids"].as_array().is_some_and(|g| g.iter().any(|id| id.as_i64() == Some(16))),
            })
        })
        .take(12)
        .collect();
    // Per gli anime vengono prima i risultati d'animazione
    if kind == Kind::Anime {
        results.sort_by_key(|r| !r.animazione);
    }
    Ok(Json(results))
}

// ---------- Scheda ----------

#[derive(Debug, Serialize)]
pub struct Genre {
    id: i32,
    genere: String,
}

#[derive(Debug, Serialize)]
pub struct ImageOut {
    /// Da inviare al form (`poster_url`, ...): viene scaricata e convertita in WebP alla creazione
    url: String,
    anteprima: String,
}

#[derive(Debug, Serialize)]
pub struct SeasonOut {
    numero: i64,
    nome: String,
    episodi: i64,
}

/// Titolo già presente nel catalogo con lo stesso nome (per evitare doppioni).
#[derive(Debug, Serialize)]
pub struct Existing {
    id: i32,
    titolo: String,
    absolute_url: String,
    bozza: bool,
}

#[derive(Debug, Serialize)]
pub struct Prefill {
    tmdb_id: i64,
    esistenti: Vec<Existing>,
    titolo: String,
    descrizione: String,
    voto: Option<f64>,
    data_uscita: Option<String>,
    durata: Option<String>,
    eta_consigliata: Option<String>,
    trailer: Option<String>,
    /// Generi del sito che corrispondono a quelli di TMDB
    generi: Vec<Genre>,
    /// Nomi dei generi di TMDB (anche quelli senza corrispondenza)
    generi_tmdb: Vec<String>,
    poster: Option<ImageOut>,
    /// Poster disponibili su TMDB (il primo è `poster`), da scegliere nel form
    posters: Vec<ImageOut>,
    background: Option<ImageOut>,
    logo: Option<ImageOut>,
    screenshots: Vec<ImageOut>,
    stagioni: Vec<SeasonOut>,
}

fn image_out(path: Option<&str>, preview: &str) -> Option<ImageOut> {
    Some(ImageOut { url: image("original", path)?, anteprima: image(preview, path)? })
}

/// Classificazione italiana (es. "VM14", "T", "6+") nel formato del sito ("14+", "T").
fn age_rating(raw: &str) -> Option<String> {
    let raw = raw.trim().to_uppercase();
    if raw == "T" || raw == "TUTTI" {
        return Some("T".into());
    }
    let digits: String = raw.chars().filter(char::is_ascii_digit).collect();
    digits.parse::<u8>().ok().filter(|n| (1..=21).contains(n)).map(|n| format!("{n}+"))
}

fn italian_rating(kind: Kind, data: &Value) -> Option<String> {
    let entries = if kind == Kind::Film { &data["release_dates"]["results"] } else { &data["content_ratings"]["results"] };
    let italy = entries.as_array()?.iter().find(|e| e["iso_3166_1"] == "IT")?;
    if kind == Kind::Film {
        italy["release_dates"].as_array()?.iter().filter_map(|r| r["certification"].as_str()).find_map(age_rating)
    } else {
        italy["rating"].as_str().and_then(age_rating)
    }
}

/// Trailer YouTube: prima quello in italiano, poi gli altri.
fn trailer(data: &Value) -> Option<String> {
    let videos = data["videos"]["results"].as_array()?;
    let youtube = |v: &&Value| v["site"] == "YouTube" && v["key"].is_string();
    let pick = videos
        .iter()
        .filter(youtube)
        .filter(|v| v["type"] == "Trailer")
        .min_by_key(|v| (v["iso_639_1"] != "it", v["official"] != true))
        .or_else(|| videos.iter().filter(youtube).find(|v| v["type"] == "Teaser"))?;
    Some(format!("https://www.youtube.com/watch?v={}", pick["key"].as_str()?))
}

/// Nomi alternativi dei generi di TMDB rispetto a quelli usati sul sito.
fn genre_aliases(name: &str) -> Vec<String> {
    let lower = name.trim().to_lowercase();
    let mut out = vec![lower.clone()];
    let extra: &[&str] = match lower.as_str() {
        "action" => &["azione"],
        "adventure" => &["avventura"],
        "sci-fi" => &["fantascienza", "sci-fi"],
        "fantascienza" => &["sci-fi"],
        "war" | "guerra" => &["guerra"],
        "kids" => &["bambini", "kids"],
        "storia" => &["storico"],
        "musica" => &["musicale"],
        "romance" => &["romantico", "sentimentale"],
        "mistero" => &["suspense"],
        "dramma" => &["drammatico"],
        "crime" => &["crime", "thriller"],
        "famiglia" => &["famiglia", "bambini"],
        _ => &[],
    };
    out.extend(extra.iter().map(|s| s.to_string()));
    out
}

async fn match_genres(state: &AppState, kind: Kind, names: &[String]) -> AppResult<Vec<Genre>> {
    let (table, ..) = kind.genre_tables();
    let rows: Vec<(i32, String)> = sqlx::query_as(&format!("SELECT id, genere FROM {table} ORDER BY id")).fetch_all(&state.pg).await?;
    let mut matched: Vec<Genre> = Vec::new();
    for name in names {
        // "Action & Adventure", "Sci-Fi & Fantasy", "War & Politics"
        for part in name.split('&') {
            let aliases = genre_aliases(part);
            // Il primo alias presente sul sito (in ordine di preferenza)
            if let Some((id, genere)) = aliases.iter().find_map(|a| rows.iter().find(|(_, g)| g.to_lowercase() == *a)) {
                if !matched.iter().any(|g| g.id == *id) {
                    matched.push(Genre { id: *id, genere: genere.clone() });
                }
            }
        }
    }
    if kind == Kind::Anime {
        if let Some((id, genere)) = rows.iter().find(|(_, g)| g == "Anime") {
            if !matched.iter().any(|g| g.id == *id) {
                matched.push(Genre { id: *id, genere: genere.clone() });
            }
        }
    }
    Ok(matched)
}

/// `GET /api/admin/tmdb/{tipo}/{tmdb_id}/`: dati per compilare il form di un nuovo titolo.
pub async fn details(
    State(state): State<AppState>,
    RequireStaff(_): RequireStaff,
    Path((segment, tmdb_id)): Path<(String, i64)>,
) -> AppResult<Json<Prefill>> {
    let kind = kind_from(&segment)?;
    let mt = media_type(kind);
    let extra = if kind == Kind::Film { "videos,images,release_dates" } else { "videos,images,content_ratings" };
    let path = format!("/{mt}/{tmdb_id}");
    let data = get(
        &state,
        &path,
        &[
            ("language", "it-IT"),
            ("append_to_response", extra),
            ("include_image_language", "it,en,null"),
            ("include_video_language", "it,en"),
        ],
    )
    .await?;

    let titolo = text(&data, "title").or_else(|| text(&data, "name")).ok_or(AppError::NotFound)?;
    // Senza trama in italiano si usa quella in inglese
    let descrizione = match text(&data, "overview") {
        Some(d) => d,
        None => text(&get(&state, &path, &[("language", "en-US")]).await?, "overview").unwrap_or_default(),
    };
    let voto = data["vote_average"]
        .as_f64()
        .filter(|v| *v > 0.0 && data["vote_count"].as_i64().unwrap_or(0) > 0)
        .map(|v| (v * 10.0).round() / 10.0);
    let durata = if kind == Kind::Film {
        data["runtime"].as_i64().filter(|m| *m > 0).map(|m| format!("{m} min"))
    } else {
        data["episode_run_time"]
            .as_array()
            .and_then(|r| r.first())
            .and_then(Value::as_i64)
            .or_else(|| data["last_episode_to_air"]["runtime"].as_i64())
            .filter(|m| *m > 0)
            .map(|m| format!("{m} min per episodio"))
    };
    let generi_tmdb: Vec<String> = data["genres"].as_array().into_iter().flatten().filter_map(|g| text(g, "name")).collect();
    let generi = match_genres(&state, kind, &generi_tmdb).await?;
    let original = text(&data, "original_title").or_else(|| text(&data, "original_name")).unwrap_or_default();
    let rows: Vec<(i32, String, Option<String>, bool)> = sqlx::query_as(&format!(
        "SELECT id, titolo, slug, bozza FROM {} WHERE lower(titolo) IN (lower($1), lower($2)) ORDER BY id LIMIT 5",
        kind.table()
    ))
    .bind(&titolo)
    .bind(&original)
    .fetch_all(&state.pg)
    .await?;
    let esistenti = rows
        .into_iter()
        .map(|(id, titolo, slug, bozza)| Existing { id, titolo, absolute_url: kind.absolute_url(slug.as_deref().unwrap_or_default()), bozza })
        .collect();

    // Immagini: sfondo e screenshot senza scritte (lingua nulla), logo in italiano o inglese
    let images = &data["images"];
    let backdrops: Vec<&str> = images["backdrops"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|b| b["iso_639_1"].is_null())
        .filter_map(|b| b["file_path"].as_str())
        .collect();
    let background_path = backdrops.first().copied().or_else(|| data["backdrop_path"].as_str());
    let screenshots = backdrops
        .iter()
        .filter(|p| Some(**p) != background_path)
        .take(MAX_SCREENSHOTS)
        .filter_map(|p| image_out(Some(p), "w300"))
        .collect();
    let logo_path = images["logos"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|l| l["file_path"].as_str().is_some_and(|p| p.ends_with(".png")))
        .min_by_key(|l| match l["iso_639_1"].as_str() {
            Some("it") => 0,
            Some("en") => 1,
            _ => 2,
        })
        .and_then(|l| l["file_path"].as_str());

    // Poster: quello principale di TMDB, poi gli altri in italiano, senza scritte e in inglese
    // (a parità di lingua nell'ordine di TMDB, cioè per voto)
    let poster_path = data["poster_path"].as_str();
    let mut other_posters: Vec<(u8, &str)> = images["posters"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|p| {
            let rank = match p["iso_639_1"].as_str() {
                Some("it") => 0,
                None => 1,
                _ => 2,
            };
            Some((rank, p["file_path"].as_str()?))
        })
        .filter(|(_, path)| Some(*path) != poster_path)
        .collect();
    other_posters.sort_by_key(|(rank, _)| *rank);
    let posters = poster_path
        .into_iter()
        .chain(other_posters.into_iter().map(|(_, path)| path))
        .take(MAX_POSTERS)
        .filter_map(|path| image_out(Some(path), "w185"))
        .collect();

    let stagioni = data["seasons"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|s| {
            Some(SeasonOut {
                numero: s["season_number"].as_i64()?,
                nome: text(s, "name").unwrap_or_default(),
                episodi: s["episode_count"].as_i64().unwrap_or(0),
            })
        })
        .collect();

    Ok(Json(Prefill {
        tmdb_id,
        esistenti,
        titolo,
        descrizione,
        voto,
        data_uscita: year(&data),
        durata,
        eta_consigliata: italian_rating(kind, &data),
        trailer: trailer(&data),
        generi,
        generi_tmdb,
        poster: image_out(poster_path, "w342"),
        posters,
        background: image_out(background_path, "w780"),
        logo: image_out(logo_path, "w300"),
        screenshots,
        stagioni,
    }))
}

// ---------- Episodi di una stagione ----------

#[derive(Debug, Serialize)]
pub struct EpisodeOut {
    numero: i64,
    nome: String,
    miniatura: Option<ImageOut>,
}

/// TMDB usa "Episodio N" quando manca la traduzione italiana.
fn is_placeholder(name: &str, number: i64) -> bool {
    let n = name.trim().to_lowercase();
    n.is_empty() || n == format!("episodio {number}") || n == format!("episode {number}")
}

/// `GET /api/admin/tmdb/tv/{tmdb_id}/stagione/{numero}/`: nomi (in italiano, altrimenti in inglese)
/// e miniature degli episodi.
pub async fn season(
    State(state): State<AppState>,
    RequireStaff(_): RequireStaff,
    Path((tmdb_id, number)): Path<(i64, i64)>,
) -> AppResult<Json<Vec<EpisodeOut>>> {
    let path = format!("/tv/{tmdb_id}/season/{number}");
    let it = get(&state, &path, &[("language", "it-IT")]).await?;
    let episodes = it["episodes"].as_array().cloned().unwrap_or_default();
    let needs_english = episodes
        .iter()
        .any(|e| is_placeholder(e["name"].as_str().unwrap_or_default(), e["episode_number"].as_i64().unwrap_or(0)));
    let english = if needs_english { Some(get(&state, &path, &[("language", "en-US")]).await?) } else { None };
    let english_name = |number: i64| -> Option<String> {
        english.as_ref()?["episodes"]
            .as_array()?
            .iter()
            .find(|e| e["episode_number"].as_i64() == Some(number))
            .and_then(|e| text(e, "name"))
            .filter(|n| !is_placeholder(n, number))
    };
    Ok(Json(
        episodes
            .iter()
            .filter_map(|e| {
                let numero = e["episode_number"].as_i64()?;
                let it_name = text(e, "name").filter(|n| !is_placeholder(n, numero));
                let nome = it_name.or_else(|| english_name(numero)).unwrap_or_else(|| format!("Episodio {numero}"));
                Some(EpisodeOut { numero, nome, miniatura: image_out(e["still_path"].as_str(), "w300") })
            })
            .collect(),
    ))
}

// ---------- Immagini da URL ----------

/// Scarica un'immagine di TMDB (solo da `image.tmdb.org`).
pub async fn download_image(state: &AppState, url: &str, field: &str) -> AppResult<Vec<u8>> {
    if !url.starts_with(IMAGE_BASE) || url.contains("..") {
        return Err(AppError::field(field, "Si possono importare solo immagini di TMDB."));
    }
    let fail = |msg: String| AppError::field(field, msg);
    let response = state.http.get(url).send().await.map_err(|e| fail(format!("Immagine non scaricata: {e}")))?;
    if !response.status().is_success() {
        return Err(fail(format!("TMDB ha risposto {} per l'immagine.", response.status())));
    }
    if response.content_length().is_some_and(|len| len as usize > super::images::MAX_UPLOAD_BYTES) {
        return Err(fail("L'immagine supera i 20 MB.".into()));
    }
    let bytes = response.bytes().await.map_err(|e| fail(format!("Immagine non scaricata: {e}")))?;
    if bytes.len() > super::images::MAX_UPLOAD_BYTES {
        return Err(fail("L'immagine supera i 20 MB.".into()));
    }
    Ok(bytes.to_vec())
}

impl Upload {
    /// Scarica le immagini indicate per URL (`poster_url`, `background_url`, `logo_url`,
    /// `screenshot_url` ripetibile) quando non è stato caricato un file per lo stesso campo.
    pub async fn fetch_remote(&mut self, state: &AppState) -> AppResult<()> {
        for (url_field, file_field) in [("poster_url", "poster"), ("background_url", "background"), ("logo_url", "logo")] {
            if self.file_count(file_field) == 0 {
                if let Some(url) = self.text(url_field) {
                    let bytes = download_image(state, &url, file_field).await?;
                    self.files.entry(file_field.to_string()).or_default().push(bytes);
                }
            }
        }
        let urls = self.values("screenshot_url");
        for url in urls.into_iter().take(12) {
            let bytes = download_image(state, &url, "screenshots").await?;
            self.files.entry("screenshots".to_string()).or_default().push(bytes);
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn classificazione_italiana() {
        assert_eq!(age_rating("VM14").as_deref(), Some("14+"));
        assert_eq!(age_rating("T").as_deref(), Some("T"));
        assert_eq!(age_rating("6+").as_deref(), Some("6+"));
        assert_eq!(age_rating("NR"), None);
    }

    #[test]
    fn nomi_segnaposto() {
        assert!(is_placeholder("Episodio 3", 3));
        assert!(is_placeholder("Episode 3", 3));
        assert!(!is_placeholder("Il viaggio inizia", 3));
    }

    #[test]
    fn alias_dei_generi() {
        assert!(genre_aliases("Sci-Fi ").contains(&"fantascienza".to_string()));
        assert_eq!(genre_aliases("Animazione"), vec!["animazione"]);
    }
}
