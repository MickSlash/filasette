//! Riepilogo dell'anno: ore guardate, generi, titoli, mesi, badge e commenti.
//!
//! `core_riprendivideo` (Django) non ha date: da novembre 2026 ogni salvataggio dell'avanzamento
//! aggiunge i secondi guardati davvero a `lc_watch_log` (una riga per profilo, contenuto e giorno).
//! - Dal 2027 il riepilogo di un anno usa solo `lc_watch_log` di quell'anno.
//! - Per il 2026 (`modalita: "storico"`) usa tutto quello che c'è in `core_riprendivideo`, cioè
//!   "da sempre", senza i mesi.
//!
//! Chi vuole rende pubblico il suo riepilogo (`lc_recap_shares`) e lo condivide con un link.

use std::collections::{HashMap, HashSet};

use axum::{
    extract::{Path, State},
    Json,
};
use chrono::{DateTime, Datelike, NaiveDate, TimeZone, Utc};
use redis::AsyncCommands;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use super::profile::{card, CardOut, CardRow, CARD_COLUMNS};
use crate::{
    auth::{MaybeViewer, RequireUser},
    catalog::kind::Kind,
    error::{AppError, AppResult},
    fmt,
    state::AppState,
    util::JsonOrForm,
};

/// Ultimo anno "da sempre": la cronologia con le date parte da novembre 2026
const HISTORIC_YEAR: i32 = 2026;
const FIRST_YEAR: i32 = 2026;
/// Secondi accreditati al massimo per un salvataggio (il player salva ogni pochi secondi)
const MAX_CREDIT_SECS: f64 = 300.0;
/// Senza un salvataggio precedente vicino, si accredita al massimo questo
const FIRST_CREDIT_SECS: f64 = 30.0;
const LAST_SAVE_TTL: u64 = 15 * 60;
const TOP_TITLES: usize = 5;
const TOP_GENRES: usize = 3;
/// Locandine per la parete d'apertura
const WALL_POSTERS: usize = 24;
/// Sotto questi minuti il riepilogo è "vuoto": non c'è abbastanza da raccontare
const MIN_MINUTES: f64 = 30.0;

pub async fn ensure_schema(state: &AppState) -> AppResult<()> {
    sqlx::query(
        r#"CREATE TABLE IF NOT EXISTS lc_watch_log (
               profilo_id integer NOT NULL,
               kind text NOT NULL,
               oggetto char(1) NOT NULL,
               object_id integer NOT NULL,
               giorno date NOT NULL,
               secondi integer NOT NULL DEFAULT 0,
               PRIMARY KEY (profilo_id, kind, oggetto, object_id, giorno)
           )"#,
    )
    .execute(&state.pg)
    .await?;
    sqlx::query("CREATE INDEX IF NOT EXISTS lc_watch_log_giorno_idx ON lc_watch_log (profilo_id, giorno)").execute(&state.pg).await?;
    sqlx::query(
        r#"CREATE TABLE IF NOT EXISTS lc_recap_shares (
               profilo_id integer NOT NULL,
               anno integer NOT NULL,
               creato timestamptz NOT NULL DEFAULT now(),
               PRIMARY KEY (profilo_id, anno)
           )"#,
    )
    .execute(&state.pg)
    .await?;
    Ok(())
}

// ---------- Registro di visione ----------

/// Contenuto guardato: `f` film, `e` episodio, `s` speciale degli anime.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum Object {
    Film,
    Episode(Kind),
    Special,
}

impl Object {
    fn code(self) -> &'static str {
        match self {
            Self::Film => "f",
            Self::Episode(_) => "e",
            Self::Special => "s",
        }
    }

    fn kind(self) -> Kind {
        match self {
            Self::Film => Kind::Film,
            Self::Episode(kind) => kind,
            Self::Special => Kind::Anime,
        }
    }

    fn from_parts(kind: &str, code: &str) -> Option<Self> {
        let kind = Kind::from_path(kind)?;
        match (code, kind) {
            ("f", Kind::Film) => Some(Self::Film),
            ("e", Kind::Anime | Kind::SerieTv) => Some(Self::Episode(kind)),
            ("s", Kind::Anime) => Some(Self::Special),
            _ => None,
        }
    }

    /// Dal tipo di `django_content_type` usato da `core_riprendivideo`.
    fn from_content_type(app: &str, model: &str) -> Option<Self> {
        match (app, model) {
            ("Film", "film") => Some(Self::Film),
            ("Anime", "episodi") => Some(Self::Episode(Kind::Anime)),
            ("SerieTV", "episodi") => Some(Self::Episode(Kind::SerieTv)),
            ("Anime", "specialivideo") => Some(Self::Special),
            _ => None,
        }
    }
}

/// Dopo un salvataggio dell'avanzamento: aggiunge al giorno di oggi i secondi guardati davvero.
/// Gli spostamenti in avanti nel video non contano: al massimo il tempo passato dal salvataggio
/// precedente. Gli errori si registrano e basta (non deve fallire il salvataggio).
pub async fn log_progress(state: &AppState, profilo: i32, object: Object, object_id: i32, before: Option<f64>, now: f64) {
    let advanced = now - before.unwrap_or(0.0);
    if !(advanced > 0.5) {
        return;
    }
    let key = format!("lc:watchlog:{profilo}:{}:{}:{object_id}", object.kind().path(), object.code());
    let mut redis = state.redis.clone();
    let stamp = Utc::now().timestamp();
    let last: Option<i64> = redis.get(&key).await.unwrap_or(None);
    let _: redis::RedisResult<()> = redis.set_ex(&key, stamp, LAST_SAVE_TTL).await;
    let elapsed = last.map(|l| (stamp - l).max(0) as f64 + 2.0).unwrap_or(FIRST_CREDIT_SECS);
    let credit = advanced.min(elapsed).min(MAX_CREDIT_SECS).round() as i32;
    if credit <= 0 {
        return;
    }
    let day = Utc::now().with_timezone(&state.cfg.timezone).date_naive();
    let result = sqlx::query(
        "INSERT INTO lc_watch_log (profilo_id, kind, oggetto, object_id, giorno, secondi) VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (profilo_id, kind, oggetto, object_id, giorno) DO UPDATE SET secondi = lc_watch_log.secondi + EXCLUDED.secondi",
    )
    .bind(profilo)
    .bind(object.kind().path())
    .bind(object.code())
    .bind(object_id)
    .bind(day)
    .bind(credit)
    .execute(&state.pg)
    .await;
    if let Err(err) = result {
        tracing::warn!(error = %err, "registro di visione non salvato");
    }
}

// ---------- Calcolo ----------

/// Secondi e "visto" per contenuto.
type Watched = HashMap<(Object, i32), (f64, bool)>;

async fn historic(state: &AppState, profilo: i32) -> AppResult<Watched> {
    let rows: Vec<(String, String, i32, Option<f64>, Option<f64>, bool)> = sqlx::query_as(
        r#"SELECT ct.app_label, ct.model, r.object_id, r.tempo, r."videoDuration", r.completed
           FROM core_riprendivideo r JOIN django_content_type ct ON ct.id = r.content_type_id
           WHERE r.utente_id = $1"#,
    )
    .bind(profilo)
    .fetch_all(&state.pg)
    .await?;
    let mut out = Watched::new();
    for (app, model, id, tempo, durata, completed) in rows {
        let Some(object) = Object::from_content_type(&app, &model) else { continue };
        let secs = if completed { durata.or(tempo) } else { tempo }.unwrap_or(0.0).max(0.0);
        let entry = out.entry((object, id)).or_insert((0.0, false));
        entry.0 = entry.0.max(secs);
        entry.1 |= completed;
    }
    Ok(out)
}

fn year_bounds(state: &AppState, year: i32) -> (NaiveDate, NaiveDate, DateTime<Utc>, DateTime<Utc>) {
    let start = NaiveDate::from_ymd_opt(year, 1, 1).expect("anno valido");
    let end = NaiveDate::from_ymd_opt(year + 1, 1, 1).expect("anno valido");
    let at = |d: NaiveDate| {
        state
            .cfg
            .timezone
            .from_local_datetime(&d.and_hms_opt(0, 0, 0).expect("mezzanotte"))
            .earliest()
            .map(|t| t.with_timezone(&Utc))
            .unwrap_or_else(|| Utc.from_utc_datetime(&d.and_hms_opt(0, 0, 0).expect("mezzanotte")))
    };
    (start, end, at(start), at(end))
}

async fn from_log(state: &AppState, profilo: i32, start: NaiveDate, end: NaiveDate) -> AppResult<(Watched, Vec<(i32, f64)>)> {
    let rows: Vec<(String, String, i32, i64)> = sqlx::query_as(
        "SELECT kind, oggetto, object_id, sum(secondi)::bigint FROM lc_watch_log
         WHERE profilo_id = $1 AND giorno >= $2 AND giorno < $3 GROUP BY kind, oggetto, object_id",
    )
    .bind(profilo)
    .bind(start)
    .bind(end)
    .fetch_all(&state.pg)
    .await?;
    // "Visto" dall'avanzamento di Django
    let done: HashSet<(Object, i32)> = historic(state, profilo).await?.into_iter().filter(|(_, (_, c))| *c).map(|(k, _)| k).collect();
    let mut out = Watched::new();
    for (kind, code, id, secs) in rows {
        let Some(object) = Object::from_parts(&kind, code.trim()) else { continue };
        out.insert((object, id), (secs as f64, done.contains(&(object, id))));
    }
    let months: Vec<(f64, i64)> = sqlx::query_as(
        "SELECT extract(month FROM giorno)::float8, sum(secondi)::bigint FROM lc_watch_log
         WHERE profilo_id = $1 AND giorno >= $2 AND giorno < $3 GROUP BY 1 ORDER BY 1",
    )
    .bind(profilo)
    .bind(start)
    .bind(end)
    .fetch_all(&state.pg)
    .await?;
    Ok((out, months.into_iter().map(|(m, s)| (m as i32, s as f64)).collect()))
}

/// Titolo di ogni episodio e speciale: (oggetto, id) → (tipo, id del titolo).
async fn titles_of(state: &AppState, watched: &Watched) -> AppResult<HashMap<(Object, i32), (Kind, i32)>> {
    let mut out = HashMap::new();
    for ((object, id), _) in watched {
        if *object == Object::Film {
            out.insert((*object, *id), (Kind::Film, *id));
        }
    }
    for kind in [Kind::Anime, Kind::SerieTv] {
        let Some(tables) = kind.season_tables() else { continue };
        let ids: Vec<i32> = watched.keys().filter(|(o, _)| *o == Object::Episode(kind)).map(|(_, id)| *id).collect();
        if ids.is_empty() {
            continue;
        }
        let rows: Vec<(i32, i32)> = sqlx::query_as(&format!(
            "SELECT e.id, s.{fk} FROM {e} e JOIN {s} s ON s.id = e.stagione_id WHERE e.id = ANY($1)",
            fk = tables.season_fk,
            e = tables.episodes,
            s = tables.seasons
        ))
        .bind(&ids)
        .fetch_all(&state.pg)
        .await?;
        for (id, media) in rows {
            out.insert((Object::Episode(kind), id), (kind, media));
        }
    }
    let specials: Vec<i32> = watched.keys().filter(|(o, _)| *o == Object::Special).map(|(_, id)| *id).collect();
    if !specials.is_empty() {
        let rows: Vec<(i32, i32)> = sqlx::query_as(r#"SELECT sp.id, s.anime_id FROM "Anime_specialivideo" sp JOIN "Anime_stagioni" s ON s.id = sp.stagione_id WHERE sp.id = ANY($1)"#)
            .bind(&specials)
            .fetch_all(&state.pg)
            .await?;
        for (id, media) in rows {
            out.insert((Object::Special, id), (Kind::Anime, media));
        }
    }
    Ok(out)
}

#[derive(Debug, Serialize)]
struct TopTitle {
    #[serde(flatten)]
    card: CardOut,
    tipo: &'static str,
    ore: f64,
    minuti: i64,
    /// Episodi visti per intero (anime e serie)
    episodi: usize,
}

#[derive(Debug, Serialize)]
struct GenreOut {
    nome: String,
    percentuale: f64,
}

fn hours(secs: f64) -> f64 {
    (secs / 360.0).round() / 10.0
}

async fn build(state: &AppState, profilo: i32, year: i32) -> AppResult<Value> {
    let historic_mode = year <= HISTORIC_YEAR;
    let (start, end, from, to) = year_bounds(state, year);
    let (watched, months) = if historic_mode { (historic(state, profilo).await?, Vec::new()) } else { from_log(state, profilo, start, end).await? };
    let owners = titles_of(state, &watched).await?;

    // Per titolo: secondi ed episodi visti
    let mut per_title: HashMap<(Kind, i32), (f64, usize)> = HashMap::new();
    let mut by_kind: HashMap<Kind, f64> = HashMap::new();
    let (mut films, mut episodes) = (0usize, 0usize);
    for (key, (secs, done)) in &watched {
        let Some(&(kind, media)) = owners.get(key) else { continue };
        let entry = per_title.entry((kind, media)).or_default();
        entry.0 += secs;
        *by_kind.entry(kind).or_default() += secs;
        if *done {
            if key.0 == Object::Film {
                films += 1;
            } else {
                episodes += 1;
                entry.1 += 1;
            }
        }
    }
    let total: f64 = per_title.values().map(|v| v.0).sum();

    // Titoli più guardati, con la scheda
    let mut ranked: Vec<((Kind, i32), (f64, usize))> = per_title.iter().map(|(k, v)| (*k, *v)).collect();
    ranked.sort_by(|a, b| b.1 .0.total_cmp(&a.1 .0));
    let mut top = Vec::new();
    for ((kind, media), (secs, eps)) in ranked.iter().filter(|r| r.1 .0 >= 60.0).take(TOP_TITLES) {
        let row: Option<CardRow> = sqlx::query_as(&format!("SELECT {CARD_COLUMNS} FROM {} m WHERE m.id = $1 AND NOT m.bozza", kind.table()))
            .bind(media)
            .fetch_optional(&state.pg)
            .await?;
        if let Some(row) = row {
            top.push(TopTitle { card: card(state, *kind, row), tipo: kind.path(), ore: hours(*secs), minuti: (secs / 60.0).round() as i64, episodi: *eps });
        }
    }

    // Locandine dei titoli guardati, i più guardati prima, per la parete d'apertura
    let wall: Vec<(Kind, i32)> = ranked.iter().take(WALL_POSTERS).map(|r| r.0).collect();
    let mut posters: HashMap<(Kind, i32), String> = HashMap::new();
    for kind in Kind::ALL {
        let ids: Vec<i32> = wall.iter().filter(|(k, _)| *k == kind).map(|(_, id)| *id).collect();
        if ids.is_empty() {
            continue;
        }
        let rows: Vec<(i32, Option<String>)> = sqlx::query_as(&format!("SELECT id, immagine_poster FROM {} WHERE id = ANY($1) AND NOT bozza", kind.table()))
            .bind(&ids)
            .fetch_all(&state.pg)
            .await?;
        for (id, poster) in rows {
            if let Some(url) = fmt::media_url(&state.cfg.media_base_url, poster.as_deref()) {
                posters.insert((kind, id), url);
            }
        }
    }
    let locandine: Vec<String> = wall.iter().filter_map(|key| posters.remove(key)).collect();

    // Generi, pesati sul tempo guardato
    let mut genre_secs: HashMap<String, f64> = HashMap::new();
    for kind in Kind::ALL {
        let ids: Vec<i32> = per_title.keys().filter(|(k, _)| *k == kind).map(|(_, id)| *id).collect();
        if ids.is_empty() {
            continue;
        }
        let (genres, link, media_col, genre_col) = kind.genre_tables();
        let rows: Vec<(i32, String)> = sqlx::query_as(&format!(
            "SELECT l.{media_col}, g.genere FROM {link} l JOIN {genres} g ON g.id = l.{genre_col} WHERE l.{media_col} = ANY($1)"
        ))
        .bind(&ids)
        .fetch_all(&state.pg)
        .await?;
        for (media, genre) in rows {
            let secs = per_title.get(&(kind, media)).map_or(0.0, |v| v.0);
            *genre_secs.entry(genre.trim().to_string()).or_default() += secs;
        }
    }
    let genre_total: f64 = genre_secs.values().sum();
    let mut generi: Vec<GenreOut> = genre_secs
        .into_iter()
        .filter(|(name, _)| !name.is_empty())
        .map(|(nome, secs)| GenreOut { nome, percentuale: if genre_total > 0.0 { (secs / genre_total * 1000.0).round() / 10.0 } else { 0.0 } })
        .collect();
    generi.sort_by(|a, b| b.percentuale.total_cmp(&a.percentuale));
    generi.truncate(TOP_GENRES);

    let mese_top = months.iter().max_by(|a, b| a.1.total_cmp(&b.1)).filter(|m| m.1 > 0.0).map(|(m, s)| json!({ "mese": m, "ore": hours(*s) }));
    let mesi: Vec<Value> = months.iter().map(|(m, s)| json!({ "mese": m, "ore": hours(*s) })).collect();

    // Commenti scritti e badge presi nell'anno (questi hanno la data anche nel 2026)
    let comments_sql = Kind::ALL
        .iter()
        .map(|k| format!("(SELECT count(*) FROM {} WHERE utente_id = $1 AND data_commento >= $2 AND data_commento < $3)", k.comments_table()))
        .collect::<Vec<_>>()
        .join(" + ");
    let (commenti,): (i64,) = sqlx::query_as(&format!("SELECT {comments_sql}")).bind(profilo).bind(from).bind(to).fetch_one(&state.pg).await?;
    let badge: Vec<(String, i16)> = sqlx::query_as("SELECT badge, livello FROM lc_badges WHERE profilo_id = $1 AND ottenuto >= $2 AND ottenuto < $3 ORDER BY ottenuto")
        .bind(profilo)
        .bind(from)
        .bind(to)
        .fetch_all(&state.pg)
        .await?;

    Ok(json!({
        "anno": year,
        "modalita": if historic_mode { "storico" } else { "anno" },
        "vuoto": total / 60.0 < MIN_MINUTES,
        "ore": hours(total),
        "minuti": (total / 60.0).round() as i64,
        "film": films,
        "episodi": episodes,
        "titoli": per_title.values().filter(|v| v.0 >= 60.0).count(),
        "ripartizione": {
            "film": hours(by_kind.get(&Kind::Film).copied().unwrap_or(0.0)),
            "serietv": hours(by_kind.get(&Kind::SerieTv).copied().unwrap_or(0.0)),
            "anime": hours(by_kind.get(&Kind::Anime).copied().unwrap_or(0.0)),
        },
        "generi": generi,
        "top": top,
        "locandine": locandine,
        "mese_top": mese_top,
        "mesi": mesi,
        "commenti": commenti,
        "badge": badge.into_iter().map(|(b, l)| json!({ "badge": b, "livello": l })).collect::<Vec<_>>(),
    }))
}

fn check_year(year: i32) -> AppResult<()> {
    let current = Utc::now().year();
    if year < FIRST_YEAR || year > current {
        return Err(AppError::NotFound);
    }
    Ok(())
}

async fn shared(state: &AppState, profilo: i32, year: i32) -> AppResult<bool> {
    let row: Option<(i32,)> = sqlx::query_as("SELECT anno FROM lc_recap_shares WHERE profilo_id = $1 AND anno = $2").bind(profilo).bind(year).fetch_optional(&state.pg).await?;
    Ok(row.is_some())
}

/// `GET /api/riepilogo/{anno}/`: il mio riepilogo.
pub async fn mine(State(state): State<AppState>, RequireUser(viewer): RequireUser, Path(year): Path<i32>) -> AppResult<Json<Value>> {
    check_year(year)?;
    let profilo = viewer.profilo_id.ok_or(AppError::NotFound)?;
    let mut data = build(&state, profilo, year).await?;
    data["pubblico"] = json!(shared(&state, profilo, year).await?);
    data["utente"] = json!({ "user": viewer.username });
    data["mio"] = json!(true);
    Ok(Json(data))
}

/// `GET /api/riepilogo/{anno}/{username}/`: il riepilogo di un utente, se l'ha reso pubblico.
pub async fn public(State(state): State<AppState>, MaybeViewer(viewer): MaybeViewer, Path((year, username)): Path<(i32, String)>) -> AppResult<Json<Value>> {
    check_year(year)?;
    let row: Option<(i32, String, String)> = sqlx::query_as(
        "SELECT p.id, u.username, p.immagine_profilo FROM auth_user u JOIN core_profilo p ON p.user_id = u.id WHERE lower(u.username) = lower($1) AND u.is_active",
    )
    .bind(username.trim())
    .fetch_optional(&state.pg)
    .await?;
    let (profilo, user, avatar) = row.ok_or(AppError::NotFound)?;
    let mine = viewer.as_ref().and_then(|v| v.profilo_id) == Some(profilo);
    let public = shared(&state, profilo, year).await?;
    if !public && !mine {
        return Err(AppError::NotFound);
    }
    let mut data = build(&state, profilo, year).await?;
    data["pubblico"] = json!(public);
    data["utente"] = json!({ "user": user, "immagine_profilo": fmt::media_url(&state.cfg.media_base_url, Some(&avatar)) });
    data["mio"] = json!(mine);
    Ok(Json(data))
}

#[derive(Debug, Deserialize)]
pub struct ShareBody {
    pubblico: bool,
}

/// `POST /api/riepilogo/{anno}/condividi/` `{pubblico}`: rende pubblico (o privato) il mio riepilogo.
pub async fn share(State(state): State<AppState>, RequireUser(viewer): RequireUser, Path(year): Path<i32>, JsonOrForm(body): JsonOrForm<ShareBody>) -> AppResult<Json<Value>> {
    check_year(year)?;
    let profilo = viewer.profilo_id.ok_or(AppError::NotFound)?;
    if body.pubblico {
        sqlx::query("INSERT INTO lc_recap_shares (profilo_id, anno) VALUES ($1, $2) ON CONFLICT DO NOTHING").bind(profilo).bind(year).execute(&state.pg).await?;
    } else {
        sqlx::query("DELETE FROM lc_recap_shares WHERE profilo_id = $1 AND anno = $2").bind(profilo).bind(year).execute(&state.pg).await?;
    }
    Ok(Json(json!({ "pubblico": body.pubblico })))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn oggetti() {
        assert_eq!(Object::from_parts("anime", "s"), Some(Object::Special));
        assert_eq!(Object::from_parts("serietv", "s"), None);
        assert_eq!(Object::from_content_type("SerieTV", "episodi"), Some(Object::Episode(Kind::SerieTv)));
        assert_eq!(Object::Episode(Kind::Anime).code(), "e");
    }

    #[test]
    fn ore_con_un_decimale() {
        assert_eq!(hours(5400.0), 1.5);
        assert_eq!(hours(0.0), 0.0);
    }
}
