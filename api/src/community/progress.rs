//! Avanzamento della visione (`core_riprendivideo`, la stessa tabella di Django) e "Continua a guardare".
//!
//! Una riga per (profilo, contenuto): film, episodio o speciale. La tabella non ha una data di
//! aggiornamento: a ogni salvataggio la riga viene cancellata e reinserita, così l'id più alto è
//! sempre l'ultima cosa guardata (e niente migrazioni sullo schema condiviso con Django).

use std::collections::{HashMap, HashSet};

use axum::{
    extract::{Path, State},
    Json,
};
use serde::Deserialize;
use serde_json::{json, Value};

use crate::{
    auth::RequireUser,
    cache,
    catalog::kind::Kind,
    error::{AppError, AppResult},
    fmt,
    state::AppState,
    util::JsonOrForm,
};

use super::profile::content_type_id;

/// Oltre questa percentuale (o a meno di 90 secondi dalla fine, i titoli di coda) è "visto".
const COMPLETE_RATIO: f64 = 0.9;
const COMPLETE_TAIL_SECS: f64 = 90.0;
/// Sotto questi secondi non si salva nulla: aperto per sbaglio, non è "iniziato".
const MIN_SECONDS: f64 = 10.0;
const CONTINUE_LIMIT: usize = 12;

/// Cosa si sta guardando: film, episodio di una stagione o speciale degli anime.
#[derive(Clone, Copy, PartialEq, Eq, Hash, Debug)]
pub(super) enum Target {
    Film,
    Episode(Kind),
    Special,
}

impl Target {
    pub(super) fn content_type(self) -> (&'static str, &'static str) {
        match self {
            Target::Film => ("Film", "film"),
            Target::Episode(Kind::Anime) => ("Anime", "episodi"),
            Target::Episode(_) => ("SerieTV", "episodi"),
            Target::Special => ("Anime", "specialivideo"),
        }
    }

    /// Esiste ed è di un titolo pubblicato?
    fn exists_sql(self) -> String {
        match self {
            Target::Film => r#"SELECT EXISTS(SELECT 1 FROM "Film_film" WHERE id = $1 AND NOT bozza)"#.into(),
            Target::Episode(kind) => {
                let t = kind.season_tables().expect("episodi solo per anime e serie");
                format!(
                    "SELECT EXISTS(SELECT 1 FROM {e} e JOIN {s} s ON s.id = e.stagione_id JOIN {m} m ON m.id = s.{fk} WHERE e.id = $1 AND NOT m.bozza)",
                    e = t.episodes,
                    s = t.seasons,
                    m = kind.table(),
                    fk = t.season_fk
                )
            }
            Target::Special => r#"SELECT EXISTS(SELECT 1 FROM "Anime_specialivideo" sv JOIN "Anime_stagioni" s ON s.id = sv.stagione_id
                                   JOIN "Anime_anime" m ON m.id = s.anime_id WHERE sv.id = $1 AND NOT m.bozza)"#
                .into(),
        }
    }
}

pub(super) fn target(tipo: &str, speciale: bool) -> AppResult<Target> {
    let kind = Kind::from_path(tipo).ok_or_else(|| AppError::BadRequest("Tipo non valido.".into()))?;
    Ok(match (kind, speciale) {
        (Kind::Film, _) => Target::Film,
        (Kind::Anime, true) => Target::Special,
        (Kind::SerieTv, true) => return Err(AppError::BadRequest("Le serie TV non hanno speciali.".into())),
        (kind, false) => Target::Episode(kind),
    })
}

fn is_complete(tempo: f64, durata: f64) -> bool {
    durata > 0.0 && (tempo / durata >= COMPLETE_RATIO || durata - tempo <= COMPLETE_TAIL_SECS)
}

fn progress_json(tempo: Option<f64>, durata: Option<f64>, completed: bool) -> Value {
    let tempo = tempo.unwrap_or(0.0);
    let durata = durata.unwrap_or(0.0);
    let percentuale = if completed { 100.0 } else if durata > 0.0 { (tempo / durata * 100.0).clamp(0.0, 100.0) } else { 0.0 };
    json!({ "tempo": tempo, "durata": durata, "completato": completed, "percentuale": (percentuale * 10.0).round() / 10.0 })
}

#[derive(Debug, Deserialize)]
pub struct SaveBody {
    tipo: String,
    id: i32,
    #[serde(default)]
    speciale: bool,
    tempo: f64,
    durata: f64,
}

/// `POST /api/progresso/` con `tipo` (film|anime|serietv), `id` (film o episodio), `speciale`,
/// `tempo` e `durata` in secondi. Il player lo chiama ogni pochi secondi e alla pausa.
pub async fn save(State(state): State<AppState>, RequireUser(viewer): RequireUser, JsonOrForm(body): JsonOrForm<SaveBody>) -> AppResult<Json<Value>> {
    let profilo = viewer.profilo_id.ok_or(AppError::NotFound)?;
    if !body.tempo.is_finite() || !body.durata.is_finite() || body.durata <= 0.0 || body.tempo < 0.0 || body.durata > 60.0 * 60.0 * 12.0 {
        return Err(AppError::BadRequest("Tempo o durata non validi.".into()));
    }
    cache::rate_limit(&state, &format!("progresso:{profilo}"), 40, 60).await?;

    let target = target(&body.tipo, body.speciale)?;
    let (exists,): (bool,) = sqlx::query_as(&target.exists_sql()).bind(body.id).fetch_one(&state.pg).await?;
    if !exists {
        return Err(AppError::NotFound);
    }
    let ct = content_type_id(&state, target.content_type()).await?.ok_or(AppError::NotFound)?;
    let tempo = body.tempo.min(body.durata);

    let mut tx = state.pg.begin().await?;
    // Due salvataggi insieme dallo stesso utente non devono creare righe doppie
    sqlx::query("SELECT pg_advisory_xact_lock(hashtext($1))")
        .bind(format!("riprendi:{profilo}:{ct}:{}", body.id))
        .execute(&mut *tx)
        .await?;
    let (was_complete, before): (Option<bool>, Option<f64>) =
        sqlx::query_as("SELECT bool_or(completed), max(tempo) FROM core_riprendivideo WHERE utente_id = $1 AND content_type_id = $2 AND object_id = $3")
            .bind(profilo)
            .bind(ct)
            .bind(body.id)
            .fetch_one(&mut *tx)
            .await?;
    // Appena aperto e mai salvato prima: non è ancora "iniziato"
    if was_complete.is_none() && tempo < MIN_SECONDS {
        tx.rollback().await?;
        return Ok(Json(json!({ "salvato": false })));
    }
    // Rivedere un titolo già visto non lo toglie dai "visti"
    let completed = was_complete.unwrap_or(false) || is_complete(tempo, body.durata);
    sqlx::query("DELETE FROM core_riprendivideo WHERE utente_id = $1 AND content_type_id = $2 AND object_id = $3")
        .bind(profilo)
        .bind(ct)
        .bind(body.id)
        .execute(&mut *tx)
        .await?;
    sqlx::query(
        r#"INSERT INTO core_riprendivideo (object_id, tempo, content_type_id, utente_id, completed, "completedPercentage", "videoDuration")
           VALUES ($1, $2, $3, $4, $5, $6, $7)"#,
    )
    .bind(body.id)
    .bind(tempo)
    .bind(ct)
    .bind(profilo)
    .bind(completed)
    .bind((tempo / body.durata * 100.0).clamp(0.0, 100.0))
    .bind(body.durata)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    // Secondi guardati oggi, per il riepilogo dell'anno
    let object = match target {
        Target::Film => super::recap::Object::Film,
        Target::Episode(kind) => super::recap::Object::Episode(kind),
        Target::Special => super::recap::Object::Special,
    };
    super::recap::log_progress(&state, profilo, object, body.id, before, tempo).await;
    if completed && !was_complete.unwrap_or(false) {
        super::badges::after_action(&state, Some(profilo)).await;
    }
    Ok(Json(json!({ "salvato": true, "progresso": progress_json(Some(tempo), Some(body.durata), completed) })))
}

type ProgressRow = (i32, Option<f64>, Option<f64>, bool);

/// `GET /api/progresso/{kind}/{id}/` → avanzamento del film, o di ogni episodio e speciale del titolo.
pub async fn for_title(State(state): State<AppState>, RequireUser(viewer): RequireUser, Path((segment, id)): Path<(String, i32)>) -> AppResult<Json<Value>> {
    let profilo = viewer.profilo_id.ok_or(AppError::NotFound)?;
    let kind = Kind::from_path(&segment).ok_or(AppError::NotFound)?;
    let to_map = |rows: Vec<ProgressRow>| -> serde_json::Map<String, Value> {
        rows.into_iter().map(|(id, t, d, c)| (id.to_string(), progress_json(t, d, c))).collect()
    };

    let Some(tables) = kind.season_tables() else {
        let ct = content_type_id(&state, Target::Film.content_type()).await?.ok_or(AppError::NotFound)?;
        let row: Option<ProgressRow> = sqlx::query_as(
            r#"SELECT object_id, tempo, "videoDuration", completed FROM core_riprendivideo
               WHERE utente_id = $1 AND content_type_id = $2 AND object_id = $3 ORDER BY id DESC LIMIT 1"#,
        )
        .bind(profilo)
        .bind(ct)
        .bind(id)
        .fetch_optional(&state.pg)
        .await?;
        return Ok(Json(json!({ "film": row.map(|(_, t, d, c)| progress_json(t, d, c)) })));
    };

    let ep_ct = content_type_id(&state, Target::Episode(kind).content_type()).await?.ok_or(AppError::NotFound)?;
    let episodes: Vec<ProgressRow> = sqlx::query_as(&format!(
        r#"SELECT r.object_id, r.tempo, r."videoDuration", r.completed FROM core_riprendivideo r
           JOIN {e} e ON e.id = r.object_id JOIN {s} s ON s.id = e.stagione_id
           WHERE r.utente_id = $1 AND r.content_type_id = $2 AND s.{fk} = $3"#,
        e = tables.episodes,
        s = tables.seasons,
        fk = tables.season_fk
    ))
    .bind(profilo)
    .bind(ep_ct)
    .bind(id)
    .fetch_all(&state.pg)
    .await?;

    let specials: Vec<ProgressRow> = if kind == Kind::Anime {
        let sp_ct = content_type_id(&state, Target::Special.content_type()).await?.ok_or(AppError::NotFound)?;
        sqlx::query_as(
            r#"SELECT r.object_id, r.tempo, r."videoDuration", r.completed FROM core_riprendivideo r
               JOIN "Anime_specialivideo" sv ON sv.id = r.object_id JOIN "Anime_stagioni" s ON s.id = sv.stagione_id
               WHERE r.utente_id = $1 AND r.content_type_id = $2 AND s.anime_id = $3"#,
        )
        .bind(profilo)
        .bind(sp_ct)
        .bind(id)
        .fetch_all(&state.pg)
        .await?
    } else {
        Vec::new()
    };

    Ok(Json(json!({ "episodi": to_map(episodes), "speciali": to_map(specials) })))
}

/// Dati di un titolo per la card di "Continua a guardare".
#[derive(Clone)]
struct Title {
    kind: Kind,
    id: i32,
    titolo: String,
    slug: String,
    poster: Option<String>,
    background: Option<String>,
}

/// Un episodio (o speciale) con il suo titolo.
#[derive(Clone)]
struct EpisodeInfo {
    title: Title,
    season: i32,
    number: Option<i32>,
    name: Option<String>,
    thumbnail: Option<String>,
}

/// `GET /api/continua/` → i titoli lasciati a metà, dal più recente: l'episodio da riprendere
/// oppure, se l'ultimo è finito, il successivo. I titoli finiti del tutto non compaiono.
pub async fn continue_watching(State(state): State<AppState>, RequireUser(viewer): RequireUser) -> AppResult<Json<Value>> {
    let profilo = viewer.profilo_id.ok_or(AppError::NotFound)?;
    let mut cts: HashMap<i32, Target> = HashMap::new();
    for target in [Target::Film, Target::Episode(Kind::Anime), Target::Episode(Kind::SerieTv), Target::Special] {
        if let Some(ct) = content_type_id(&state, target.content_type()).await? {
            cts.insert(ct, target);
        }
    }

    let rows: Vec<(i32, i32, Option<f64>, Option<f64>, bool)> = sqlx::query_as(
        r#"SELECT content_type_id, object_id, tempo, "videoDuration", completed FROM core_riprendivideo
           WHERE utente_id = $1 ORDER BY id DESC LIMIT 300"#,
    )
    .bind(profilo)
    .fetch_all(&state.pg)
    .await?;

    // Raggruppa gli id per tipo, per caricare titoli ed episodi con poche query
    let mut ids: HashMap<Target, Vec<i32>> = HashMap::new();
    for (ct, object, ..) in &rows {
        if let Some(target) = cts.get(ct) {
            ids.entry(*target).or_default().push(*object);
        }
    }

    let films = load_films(&state, ids.get(&Target::Film).cloned().unwrap_or_default()).await?;
    let mut episodes: HashMap<(Target, i32), EpisodeInfo> = HashMap::new();
    for kind in [Kind::Anime, Kind::SerieTv] {
        let target = Target::Episode(kind);
        for (id, info) in load_episodes(&state, kind, ids.get(&target).cloned().unwrap_or_default()).await? {
            episodes.insert((target, id), info);
        }
    }
    for (id, info) in load_specials(&state, ids.get(&Target::Special).cloned().unwrap_or_default()).await? {
        episodes.insert((Target::Special, id), info);
    }

    // Per ogni titolo conta solo la riga più recente
    let mut seen: HashSet<(Kind, i32)> = HashSet::new();
    let mut picked: Vec<(Target, i32, Option<f64>, Option<f64>, bool)> = Vec::new();
    for (ct, object, tempo, durata, completed) in rows {
        let Some(&target) = cts.get(&ct) else { continue };
        let key = match target {
            Target::Film => films.get(&object).map(|t| (Kind::Film, t.id)),
            _ => episodes.get(&(target, object)).map(|e| (e.title.kind, e.title.id)),
        };
        let Some(key) = key else { continue };
        if seen.insert(key) {
            picked.push((target, object, tempo, durata, completed));
        }
    }

    // Episodio successivo per i titoli in cui l'ultimo episodio visto è finito
    let finished_series: Vec<(Kind, i32)> = picked
        .iter()
        .filter(|(t, _, _, _, c)| *c && matches!(t, Target::Episode(_)))
        .filter_map(|(t, o, ..)| episodes.get(&(*t, *o)).map(|e| (e.title.kind, e.title.id)))
        .collect();
    let orders = episode_orders(&state, &finished_series).await?;

    let media = &state.cfg.media_base_url;
    let mut items = Vec::new();
    for (target, object, tempo, durata, completed) in picked {
        if items.len() >= CONTINUE_LIMIT {
            break;
        }
        let item = match target {
            Target::Film if !completed => films.get(&object).map(|t| item_json(media, t, None, object, false, progress_json(tempo, durata, false), false)),
            Target::Film => None,
            Target::Special if !completed => episodes.get(&(target, object)).map(|e| item_json(media, &e.title, Some(e), object, true, progress_json(tempo, durata, false), false)),
            Target::Special => None,
            Target::Episode(kind) => {
                let Some(info) = episodes.get(&(target, object)) else { continue };
                if !completed {
                    Some(item_json(media, &info.title, Some(info), object, false, progress_json(tempo, durata, false), false))
                } else {
                    // Il successivo nell'ordine delle stagioni; se era l'ultimo, il titolo è finito
                    orders.get(&(kind, info.title.id)).and_then(|order| {
                        let pos = order.iter().position(|e| e.0 == object)?;
                        let next = order.get(pos + 1)?;
                        let next_info = EpisodeInfo { title: info.title.clone(), season: next.1, number: next.2, name: next.3.clone(), thumbnail: next.4.clone() };
                        Some(item_json(media, &info.title, Some(&next_info), next.0, false, progress_json(None, None, false), true))
                    })
                }
            }
        };
        if let Some(item) = item {
            items.push(item);
        }
    }
    Ok(Json(json!({ "elementi": items })))
}

fn item_json(media: &str, title: &Title, episode: Option<&EpisodeInfo>, object: i32, special: bool, progress: Value, next: bool) -> Value {
    let label = episode.map(|e| if special || e.season == 0 { "Speciale".to_string() } else { format!("S{} · E{}", e.season, e.number.unwrap_or(0)) });
    let query = match (title.kind, special) {
        (Kind::Film, _) => String::new(),
        (_, true) => format!("?s={object}"),
        _ => format!("?e={object}"),
    };
    let image = episode
        .and_then(|e| e.thumbnail.as_deref())
        .or(title.background.as_deref())
        .or(title.poster.as_deref());
    json!({
        "tipo": title.kind.path(),
        "titolo": title.titolo,
        "url": title.kind.absolute_url(&title.slug),
        "href": format!("/guarda/{}/{}{}", title.kind.path(), title.slug, query),
        "immagine": fmt::media_url(media, image),
        "poster": fmt::media_url(media, title.poster.as_deref()),
        "etichetta": label,
        "nome_episodio": episode.and_then(|e| e.name.clone()),
        "prossimo": next,
        "progresso": progress,
    })
}

async fn load_films(state: &AppState, ids: Vec<i32>) -> AppResult<HashMap<i32, Title>> {
    if ids.is_empty() {
        return Ok(HashMap::new());
    }
    let rows: Vec<(i32, String, String, Option<String>, Option<String>)> = sqlx::query_as(
        r#"SELECT id, titolo, slug, immagine_poster, immagine_background FROM "Film_film" WHERE id = ANY($1) AND NOT bozza"#,
    )
    .bind(&ids)
    .fetch_all(&state.pg)
    .await?;
    Ok(rows
        .into_iter()
        .map(|(id, titolo, slug, poster, background)| (id, Title { kind: Kind::Film, id, titolo, slug, poster, background }))
        .collect())
}

async fn load_episodes(state: &AppState, kind: Kind, ids: Vec<i32>) -> AppResult<Vec<(i32, EpisodeInfo)>> {
    let Some(t) = kind.season_tables() else { return Ok(Vec::new()) };
    if ids.is_empty() {
        return Ok(Vec::new());
    }
    #[allow(clippy::type_complexity)]
    let rows: Vec<(i32, Option<i32>, Option<String>, Option<String>, i32, i32, String, String, Option<String>, Option<String>)> = sqlx::query_as(&format!(
        r#"SELECT e.id, e.numero_episodio, e.nome_episodio, e.thumbnail, s.numero_stagione,
                  m.id, m.titolo, m.slug, m.immagine_poster, m.immagine_background
           FROM {e} e JOIN {s} s ON s.id = e.stagione_id JOIN {m} m ON m.id = s.{fk}
           WHERE e.id = ANY($1) AND NOT m.bozza"#,
        e = t.episodes,
        s = t.seasons,
        m = kind.table(),
        fk = t.season_fk
    ))
    .bind(&ids)
    .fetch_all(&state.pg)
    .await?;
    Ok(rows
        .into_iter()
        .map(|(id, number, name, thumbnail, season, mid, titolo, slug, poster, background)| {
            (id, EpisodeInfo { title: Title { kind, id: mid, titolo, slug, poster, background }, season, number, name, thumbnail })
        })
        .collect())
}

async fn load_specials(state: &AppState, ids: Vec<i32>) -> AppResult<Vec<(i32, EpisodeInfo)>> {
    if ids.is_empty() {
        return Ok(Vec::new());
    }
    #[allow(clippy::type_complexity)]
    let rows: Vec<(i32, Option<String>, Option<String>, i32, String, String, Option<String>, Option<String>)> = sqlx::query_as(
        r#"SELECT sv.id, sv.titolo, sv.thumbnail, m.id, m.titolo, m.slug, m.immagine_poster, m.immagine_background
           FROM "Anime_specialivideo" sv JOIN "Anime_stagioni" s ON s.id = sv.stagione_id JOIN "Anime_anime" m ON m.id = s.anime_id
           WHERE sv.id = ANY($1) AND NOT m.bozza"#,
    )
    .bind(&ids)
    .fetch_all(&state.pg)
    .await?;
    Ok(rows
        .into_iter()
        .map(|(id, name, thumbnail, mid, titolo, slug, poster, background)| {
            (id, EpisodeInfo { title: Title { kind: Kind::Anime, id: mid, titolo, slug, poster, background }, season: 0, number: None, name, thumbnail })
        })
        .collect())
}

type OrderedEpisode = (i32, i32, Option<i32>, Option<String>, Option<String>);

/// Episodi in ordine di visione (stagioni dalla 1, poi episodio) per i titoli indicati.
/// La stagione 0 sta in fondo, come nella pagina di visione.
async fn episode_orders(state: &AppState, titles: &[(Kind, i32)]) -> AppResult<HashMap<(Kind, i32), Vec<OrderedEpisode>>> {
    let mut out: HashMap<(Kind, i32), Vec<OrderedEpisode>> = HashMap::new();
    for kind in [Kind::Anime, Kind::SerieTv] {
        let Some(t) = kind.season_tables() else { continue };
        let ids: Vec<i32> = titles.iter().filter(|(k, _)| *k == kind).map(|(_, id)| *id).collect();
        if ids.is_empty() {
            continue;
        }
        let rows: Vec<(i32, i32, i32, Option<i32>, Option<String>, Option<String>)> = sqlx::query_as(&format!(
            r#"SELECT s.{fk}, e.id, s.numero_stagione, e.numero_episodio, e.nome_episodio, e.thumbnail
               FROM {e} e JOIN {s} s ON s.id = e.stagione_id
               WHERE s.{fk} = ANY($1)
               ORDER BY s.{fk}, (s.numero_stagione = 0), s.numero_stagione, e.numero_episodio, e.id"#,
            e = t.episodes,
            s = t.seasons,
            fk = t.season_fk
        ))
        .bind(&ids)
        .fetch_all(&state.pg)
        .await?;
        for (media_id, id, season, number, name, thumbnail) in rows {
            out.entry((kind, media_id)).or_default().push((id, season, number, name, thumbnail));
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn completamento() {
        assert!(!is_complete(100.0, 1400.0));
        assert!(is_complete(1270.0, 1400.0)); // 90,7%
        assert!(is_complete(1320.0, 1400.0)); // a 80 secondi dalla fine
        assert!(!is_complete(10.0, 0.0));
    }

    #[test]
    fn tipo_e_speciale() {
        assert_eq!(target("film", true).unwrap(), Target::Film);
        assert_eq!(target("anime", true).unwrap(), Target::Special);
        assert_eq!(target("serietv", false).unwrap(), Target::Episode(Kind::SerieTv));
        assert!(target("serietv", true).is_err());
        assert!(target("altro", false).is_err());
    }
}
