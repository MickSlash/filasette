//! Statistiche per l'admin: utenti, commenti, catalogo, liste, visite (contate in Redis),
//! database, Redis e risorse del server.

use axum::{extract::State, http::HeaderMap, http::StatusCode, Json};
use chrono::{DateTime, Duration, Utc};
use redis::AsyncCommands;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

use crate::{
    auth::RequireStaff,
    catalog::kind::Kind,
    error::{AppError, AppResult},
    fmt,
    state::AppState,
};

/// Giorni di storico delle visite in Redis.
const KEEP_DAYS: i64 = 90;
/// Giorni mostrati nei grafici.
const CHART_DAYS: i64 = 30;
const OVERVIEW_CACHE: &str = "lc:stats:overview";

fn day_key(state: &AppState, at: DateTime<Utc>) -> String {
    at.with_timezone(&state.cfg.timezone).format("%Y%m%d").to_string()
}

fn days(state: &AppState, n: i64) -> Vec<(String, String)> {
    let now = Utc::now();
    (0..n)
        .rev()
        .map(|i| {
            let d = now - Duration::days(i);
            (day_key(state, d), d.with_timezone(&state.cfg.timezone).format("%Y-%m-%d").to_string())
        })
        .collect()
}

// ---------- Registrazione delle visite ----------

#[derive(Debug, Deserialize)]
pub struct VisitBody {
    percorso: String,
    /// IP e browser del visitatore (passati dal server del sito), solo per contare i visitatori unici
    #[serde(default)]
    ip: String,
    #[serde(default)]
    ua: String,
}

/// `POST /api/stats/visita/` (dal server del sito, con l'header `X-Stats-Key` se `STATS_KEY` è impostata):
/// conta una pagina vista. In Redis finiscono solo contatori e un'impronta anonima del visitatore.
pub async fn visit(State(state): State<AppState>, headers: HeaderMap, Json(body): Json<VisitBody>) -> AppResult<StatusCode> {
    if let Some(key) = state.cfg.stats_key.as_deref() {
        if headers.get("x-stats-key").and_then(|v| v.to_str().ok()) != Some(key) {
            return Err(AppError::Forbidden);
        }
    }
    let path: String = body.percorso.split(['?', '#']).next().unwrap_or("/").chars().take(200).collect();
    if !path.starts_with('/') || path.starts_with("/admin") || path.starts_with("/api") {
        return Ok(StatusCode::NO_CONTENT);
    }
    let day = day_key(&state, Utc::now());
    // Impronta giornaliera non reversibile: cambia ogni giorno, IP e browser non vengono salvati
    let visitor = hex::encode(&Sha256::digest(format!("{day}|{}|{}", body.ip, body.ua).as_bytes())[..12]);
    let ttl = KEEP_DAYS * 86_400;
    let mut redis = state.redis.clone();
    let (views, uniques, pages) = (format!("lc:st:views:{day}"), format!("lc:st:uv:{day}"), format!("lc:st:pages:{day}"));
    let result: redis::RedisResult<()> = redis::pipe()
        .incr(&views, 1)
        .ignore()
        .expire(&views, ttl)
        .ignore()
        .cmd("PFADD")
        .arg(&uniques)
        .arg(&visitor)
        .ignore()
        .expire(&uniques, ttl)
        .ignore()
        .zincr(&pages, &path, 1)
        .ignore()
        .expire(&pages, ttl)
        .ignore()
        .query_async(&mut redis)
        .await;
    if let Err(err) = result {
        tracing::warn!(error = %err, "visita non registrata");
    }
    if let Some((kind, slug)) = title_page(&path) {
        count_title_view(&state, kind, slug, &day, &visitor).await;
    }
    Ok(StatusCode::NO_CONTENT)
}

/// Tipo e slug se il percorso è la scheda di un titolo (`/film/slug`).
fn title_page(path: &str) -> Option<(Kind, &str)> {
    let mut parts = path.trim_matches('/').split('/');
    let (segment, slug) = (parts.next()?, parts.next()?);
    if slug.is_empty() || parts.next().is_some() {
        return None;
    }
    Some((Kind::from_path(segment)?, slug))
}

/// Fa salire `visualizzazioni`, che ordina i "più visti": una volta al giorno per visitatore,
/// così ricaricare la pagina non sposta la classifica.
async fn count_title_view(state: &AppState, kind: Kind, slug: &str, day: &str, visitor: &str) {
    let mut redis = state.redis.clone();
    let first: Option<String> = redis::cmd("SET")
        .arg(format!("lc:st:seen:{day}:{visitor}:{}:{slug}", kind.path()))
        .arg(1)
        .arg("NX")
        .arg("EX")
        .arg(86_400)
        .query_async(&mut redis)
        .await
        .unwrap_or(None);
    if first.is_none() {
        return;
    }
    let result = sqlx::query(&format!("UPDATE {} SET visualizzazioni = visualizzazioni + 1 WHERE slug = $1", kind.table()))
        .bind(slug)
        .execute(&state.pg)
        .await;
    if let Err(err) = result {
        tracing::warn!(error = %err, "visualizzazione non registrata");
    }
}

// ---------- Panoramica ----------

#[derive(Debug, Serialize)]
struct DayPoint {
    giorno: String,
    valore: i64,
}

#[derive(Debug, Serialize)]
struct VisitDay {
    giorno: String,
    visite: i64,
    visitatori: i64,
}

#[derive(Debug, Serialize)]
struct TopPage {
    percorso: String,
    visite: i64,
    titolo: Option<String>,
    immagine: Option<String>,
    tipo: Option<&'static str>,
}

async fn per_day(state: &AppState, sql: &str) -> AppResult<Vec<DayPoint>> {
    let since = Utc::now() - Duration::days(CHART_DAYS);
    let rows: Vec<(String, i64)> = sqlx::query_as(sql).bind(since).bind(state.cfg.timezone.name()).fetch_all(&state.pg).await?;
    Ok(days(state, CHART_DAYS)
        .into_iter()
        .map(|(_, iso)| DayPoint { valore: rows.iter().find(|(d, _)| *d == iso).map_or(0, |(_, v)| *v), giorno: iso })
        .collect())
}

async fn scalar(state: &AppState, sql: &str) -> AppResult<i64> {
    let (v,): (i64,) = sqlx::query_as(sql).fetch_one(&state.pg).await?;
    Ok(v)
}

fn union_all(f: impl Fn(Kind) -> String) -> String {
    Kind::ALL.iter().map(|k| f(*k)).collect::<Vec<_>>().join(" UNION ALL ")
}

/// Pagine più viste negli ultimi 7 giorni, con titolo e poster quando sono schede.
async fn top_pages(state: &AppState) -> AppResult<Vec<TopPage>> {
    let keys: Vec<String> = days(state, 7).into_iter().map(|(k, _)| format!("lc:st:pages:{k}")).collect();
    let mut redis = state.redis.clone();
    let mut cmd = redis::cmd("ZUNION");
    cmd.arg(keys.len());
    for k in &keys {
        cmd.arg(k);
    }
    cmd.arg("WITHSCORES");
    let flat: Vec<(String, f64)> = cmd.query_async(&mut redis).await.unwrap_or_default();
    let mut pages: Vec<(String, i64)> = flat.into_iter().map(|(p, s)| (p, s as i64)).collect();
    pages.sort_by(|a, b| b.1.cmp(&a.1));
    pages.truncate(8);
    let mut out = Vec::new();
    for (path, visits) in pages {
        let mut page = TopPage { percorso: path.clone(), visite: visits, titolo: None, immagine: None, tipo: None };
        if let Some((kind, slug)) = title_page(&path) {
            let row: Option<(String, Option<String>)> = sqlx::query_as(&format!("SELECT titolo, immagine_poster FROM {} WHERE slug = $1", kind.table()))
                .bind(slug)
                .fetch_optional(&state.pg)
                .await?;
            if let Some((titolo, poster)) = row {
                page.titolo = Some(titolo);
                page.immagine = fmt::media_url(&state.cfg.media_base_url, poster.as_deref());
                page.tipo = Some(kind.path());
            }
        }
        out.push(page);
    }
    Ok(out)
}

async fn visits(state: &AppState) -> AppResult<Vec<VisitDay>> {
    let list = days(state, CHART_DAYS);
    let mut redis = state.redis.clone();
    let mut pipe = redis::pipe();
    for (k, _) in &list {
        pipe.get(format!("lc:st:views:{k}")).cmd("PFCOUNT").arg(format!("lc:st:uv:{k}"));
    }
    let values: Vec<Option<i64>> = pipe.query_async(&mut redis).await.unwrap_or_else(|_| vec![None; list.len() * 2]);
    Ok(list
        .into_iter()
        .enumerate()
        .map(|(i, (_, iso))| VisitDay {
            giorno: iso,
            visite: values.get(i * 2).copied().flatten().unwrap_or(0),
            visitatori: values.get(i * 2 + 1).copied().flatten().unwrap_or(0),
        })
        .collect())
}

/// Valore di una riga di `INFO` di Redis.
fn info_value<'a>(info: &'a str, key: &str) -> Option<&'a str> {
    info.lines().find_map(|l| l.strip_prefix(key).and_then(|r| r.strip_prefix(':'))).map(str::trim)
}

async fn compute_overview(state: &AppState) -> AppResult<Value> {
    // Utenti
    let users = scalar(state, "SELECT count(*) FROM auth_user WHERE is_active").await?;
    let staff = scalar(state, "SELECT count(*) FROM auth_user WHERE is_active AND is_staff").await?;
    let active_24h = scalar(state, "SELECT count(*) FROM auth_user WHERE last_login > now() - interval '1 day'").await?;
    let active_7d = scalar(state, "SELECT count(*) FROM auth_user WHERE last_login > now() - interval '7 days'").await?;
    let banned = scalar(state, "SELECT count(*) FROM core_profilo WHERE is_banned").await?;
    let new_users = per_day(
        state,
        "SELECT to_char(date_joined AT TIME ZONE $2, 'YYYY-MM-DD') AS d, count(*) FROM auth_user WHERE date_joined >= $1 GROUP BY d",
    )
    .await?;

    // Commenti
    let comments_union = union_all(|k| format!("SELECT data_commento FROM {}", k.comments_table()));
    let comments = scalar(state, &format!("SELECT count(*) FROM ({comments_union}) c")).await?;
    let comments_day = per_day(
        state,
        &format!("SELECT to_char(data_commento AT TIME ZONE $2, 'YYYY-MM-DD') AS d, count(*) FROM ({comments_union}) c WHERE data_commento >= $1 GROUP BY d"),
    )
    .await?;

    // Catalogo
    let mut catalog = Vec::new();
    for kind in Kind::ALL {
        let (published, drafts, views): (i64, i64, i64) = sqlx::query_as(&format!(
            "SELECT count(*) FILTER (WHERE NOT bozza), count(*) FILTER (WHERE bozza), COALESCE(sum(visualizzazioni), 0)::bigint FROM {}",
            kind.table()
        ))
        .fetch_one(&state.pg)
        .await?;
        let episodes = match kind.season_tables() {
            Some(t) => scalar(state, &format!("SELECT count(*) FROM {}", t.episodes)).await?,
            None => 0,
        };
        catalog.push(json!({ "tipo": kind.path(), "pubblicati": published, "bozze": drafts, "episodi": episodes, "visualizzazioni_storiche": views }));
    }
    let (links,): (i64,) = sqlx::query_as("SELECT count(*) FROM video_link").fetch_one(&state.pg).await.unwrap_or((0,));

    // Liste e amici
    let favorites = scalar(state, &format!("SELECT count(*) FROM ({}) f", union_all(|k| format!("SELECT 1 FROM {}", k.favorites_table().0)))).await?;
    let watch_later = scalar(state, &format!("SELECT count(*) FROM ({}) f", union_all(|k| format!("SELECT 1 FROM {}", k.watch_later_table().0)))).await?;
    let follows = scalar(state, "SELECT count(*) FROM core_relazioneamici").await?;

    // Titoli più commentati
    let top_commented: Vec<(String, String, Option<String>, Option<String>, i64)> = sqlx::query_as(&format!(
        "SELECT kind, titolo, slug, poster, n FROM ({}) t ORDER BY n DESC LIMIT 6",
        union_all(|k| format!(
            "SELECT '{p}' AS kind, m.titolo, m.slug, m.immagine_poster AS poster, count(c.id) AS n
             FROM {m} m JOIN {c} c ON c.media_id = m.id GROUP BY m.id",
            p = k.path(),
            m = k.table(),
            c = k.comments_table()
        ))
    ))
    .fetch_all(&state.pg)
    .await?;
    let media = state.cfg.media_base_url.as_str();
    let top_commented: Vec<Value> = top_commented
        .into_iter()
        .filter_map(|(kind, titolo, slug, poster, n)| {
            let k = Kind::from_path(&kind)?;
            Some(json!({ "tipo": k.path(), "titolo": titolo, "url": k.absolute_url(slug.as_deref().unwrap_or_default()), "immagine": fmt::media_url(media, poster.as_deref()), "commenti": n }))
        })
        .collect();

    // Ultimi iscritti e ultimi commenti
    let latest_users: Vec<(String, String, DateTime<Utc>, bool)> = sqlx::query_as(
        "SELECT u.username, p.immagine_profilo, u.date_joined, u.is_staff FROM auth_user u JOIN core_profilo p ON p.user_id = u.id ORDER BY u.date_joined DESC LIMIT 6",
    )
    .fetch_all(&state.pg)
    .await?;
    let latest_users: Vec<Value> = latest_users
        .into_iter()
        .map(|(u, img, joined, staff)| json!({ "user": u, "avatar": fmt::media_url(media, Some(&img)), "iscritto": fmt::datetime(joined, state.cfg.timezone), "staff": staff }))
        .collect();
    let latest_comments: Vec<(String, i32, String, Option<String>, String, DateTime<Utc>, String)> = sqlx::query_as(&format!(
        "SELECT * FROM ({}) t ORDER BY data_commento DESC LIMIT 6",
        union_all(|k| format!(
            "SELECT '{p}' AS kind, c.id, m.titolo, m.slug, c.commento, c.data_commento, u.username
             FROM {c} c JOIN {m} m ON m.id = c.media_id JOIN core_profilo pr ON pr.id = c.utente_id JOIN auth_user u ON u.id = pr.user_id",
            p = k.path(),
            m = k.table(),
            c = k.comments_table()
        ))
    ))
    .fetch_all(&state.pg)
    .await?;
    let latest_comments: Vec<Value> = latest_comments
        .into_iter()
        .filter_map(|(kind, id, titolo, slug, testo, data, user)| {
            let k = Kind::from_path(&kind)?;
            let snippet: String = testo.chars().take(140).collect();
            Some(json!({ "id": id, "tipo": k.path(), "titolo": titolo, "url": k.absolute_url(slug.as_deref().unwrap_or_default()), "testo": snippet, "data": fmt::datetime(data, state.cfg.timezone), "user": user }))
        })
        .collect();

    // Database
    let (db_size, pg_version): (i64, String) = sqlx::query_as("SELECT pg_database_size(current_database()), current_setting('server_version')").fetch_one(&state.pg).await?;

    Ok(json!({
        "utenti": { "totali": users, "staff": staff, "attivi_24h": active_24h, "attivi_7g": active_7d, "sospesi": banned, "nuovi_per_giorno": new_users },
        "commenti": { "totali": comments, "per_giorno": comments_day },
        "catalogo": catalog,
        "link_video": links,
        "liste": { "preferiti": favorites, "da_guardare": watch_later, "amicizie": follows },
        "visite": visits(state).await?,
        "pagine_top": top_pages(state).await?,
        "piu_commentati": top_commented,
        "ultimi_iscritti": latest_users,
        "ultimi_commenti": latest_comments,
        "database": { "dimensione": db_size, "versione": pg_version },
        "generato": fmt::datetime(Utc::now(), state.cfg.timezone),
    }))
}

/// `GET /api/admin/stats/`: panoramica (in cache 30 secondi).
pub async fn overview(State(state): State<AppState>, RequireStaff(_): RequireStaff) -> AppResult<Json<Value>> {
    let mut redis = state.redis.clone();
    if let Ok(Some(cached)) = redis.get::<_, Option<String>>(OVERVIEW_CACHE).await {
        if let Ok(value) = serde_json::from_str(&cached) {
            return Ok(Json(value));
        }
    }
    let value = compute_overview(&state).await?;
    if let Ok(text) = serde_json::to_string(&value) {
        let _: Result<(), _> = redis.set_ex(OVERVIEW_CACHE, text, 30).await;
    }
    Ok(Json(value))
}

/// `GET /api/admin/stats/live/`: risorse del server e traffico, da interrogare ogni pochi secondi.
pub async fn live(State(state): State<AppState>, RequireStaff(_): RequireStaff) -> AppResult<Json<Value>> {
    let mut redis = state.redis.clone();
    let info: String = redis::cmd("INFO").query_async(&mut redis).await.unwrap_or_default();
    let keys: i64 = redis::cmd("DBSIZE").query_async(&mut redis).await.unwrap_or(0);
    let hits: f64 = info_value(&info, "keyspace_hits").and_then(|v| v.parse().ok()).unwrap_or(0.0);
    let misses: f64 = info_value(&info, "keyspace_misses").and_then(|v| v.parse().ok()).unwrap_or(0.0);
    let today = day_key(&state, Utc::now());
    let (views_today, uniques_today): (Option<i64>, i64) = redis::pipe()
        .get(format!("lc:st:views:{today}"))
        .cmd("PFCOUNT")
        .arg(format!("lc:st:uv:{today}"))
        .query_async(&mut redis)
        .await
        .unwrap_or((None, 0));
    let pool = &state.pg;
    Ok(Json(json!({
        "server": state.metrics.host(),
        "campioni": state.metrics.samples(),
        "traffico": state.metrics.traffic(),
        "postgres": { "connessioni": pool.size(), "inattive": pool.num_idle() },
        "redis": {
            "versione": info_value(&info, "redis_version"),
            "memoria": info_value(&info, "used_memory").and_then(|v| v.parse::<u64>().ok()),
            "chiavi": keys,
            "hit_rate": if hits + misses > 0.0 { Some(hits / (hits + misses) * 100.0) } else { None },
            "client": info_value(&info, "connected_clients").and_then(|v| v.parse::<u64>().ok()),
        },
        "oggi": { "visite": views_today.unwrap_or(0), "visitatori": uniques_today },
    })))
}

#[cfg(test)]
mod tests {
    #[test]
    fn riconosce_le_schede() {
        use super::{title_page, Kind};
        assert_eq!(title_page("/film/superman"), Some((Kind::Film, "superman")));
        assert_eq!(title_page("/serietv/dark/"), Some((Kind::SerieTv, "dark")));
        assert_eq!(title_page("/film"), None);
        assert_eq!(title_page("/film/superman/extra"), None);
        assert_eq!(title_page("/utente/mario"), None);
    }

    use super::*;

    #[test]
    fn righe_di_info() {
        let info = "# Server\r\nredis_version:7.2.4\r\nused_memory:1048576\r\nkeyspace_hits:90\r\n";
        assert_eq!(info_value(info, "redis_version"), Some("7.2.4"));
        assert_eq!(info_value(info, "used_memory"), Some("1048576"));
        assert_eq!(info_value(info, "keyspace_misses"), None);
    }
}
