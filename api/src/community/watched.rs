//! "Visto" a mano: segnare o togliere un film, un episodio, uno speciale o un titolo intero, e
//! l'elenco dei titoli visti e dei preferiti (badge sulle locandine e consigli di Linda).
//!
//! Usa la tabella dell'avanzamento (`core_riprendivideo`): un contenuto visto è una riga con
//! `completed`. Segnare tiene il punto a cui si era arrivati; togliere cancella la riga, come se il
//! contenuto non fosse mai stato aperto (sparisce anche da "Continua a guardare").

use axum::{extract::State, Json};
use serde::Deserialize;
use serde_json::{json, Value};

use super::{
    profile::content_type_id,
    progress::{target, Target},
};
use crate::{
    auth::RequireUser,
    cache,
    catalog::kind::Kind,
    error::{AppError, AppResult},
    state::AppState,
    util::JsonOrForm,
};

/// Titoli restituiti al massimo da `GET /api/visti/` per ciascuna lista.
const LIST_LIMIT: usize = 3000;

#[derive(Debug, Deserialize)]
pub struct MarkBody {
    tipo: String,
    /// Il film o il titolo intero (anime, serie TV): per id o per slug
    id: Option<i32>,
    slug: Option<String>,
    /// Un solo episodio, o uno speciale con `speciale`
    episodio: Option<i32>,
    #[serde(default)]
    speciale: bool,
    visto: bool,
}

/// Il titolo (pubblicato) a cui appartiene l'episodio o lo speciale: (id, slug).
async fn title_of_episode(state: &AppState, target: Target, episode: i32) -> AppResult<Option<(i32, Option<String>)>> {
    let sql = match target {
        Target::Episode(kind) => {
            let t = kind.season_tables().expect("episodi solo per anime e serie");
            format!(
                "SELECT m.id, m.slug FROM {e} e JOIN {s} s ON s.id = e.stagione_id JOIN {m} m ON m.id = s.{fk} WHERE e.id = $1 AND NOT m.bozza",
                e = t.episodes,
                s = t.seasons,
                m = kind.table(),
                fk = t.season_fk
            )
        }
        Target::Special => r#"SELECT m.id, m.slug FROM "Anime_specialivideo" sv JOIN "Anime_stagioni" s ON s.id = sv.stagione_id
                              JOIN "Anime_anime" m ON m.id = s.anime_id WHERE sv.id = $1 AND NOT m.bozza"#
            .into(),
        Target::Film => return Ok(None),
    };
    Ok(sqlx::query_as(&sql).bind(episode).fetch_optional(&state.pg).await?)
}

/// Episodi di un anime o di una serie nell'ordine di visione (stagione 0 in fondo, come nel player).
async fn episodes_in_order(state: &AppState, kind: Kind, media_id: i32) -> AppResult<Vec<i32>> {
    let Some(t) = kind.season_tables() else { return Ok(Vec::new()) };
    let rows: Vec<(i32,)> = sqlx::query_as(&format!(
        "SELECT e.id FROM {e} e JOIN {s} s ON s.id = e.stagione_id WHERE s.{fk} = $1
         ORDER BY (s.numero_stagione = 0), s.numero_stagione, e.numero_episodio, e.id",
        e = t.episodes,
        s = t.seasons,
        fk = t.season_fk
    ))
    .bind(media_id)
    .fetch_all(&state.pg)
    .await?;
    Ok(rows.into_iter().map(|(id,)| id).collect())
}

/// Il titolo è visto per intero? Film completato, oppure tutti gli episodi (non gli speciali).
async fn title_watched(state: &AppState, profilo: i32, kind: Kind, media_id: i32) -> AppResult<bool> {
    let target = match kind {
        Kind::Film => Target::Film,
        kind => Target::Episode(kind),
    };
    let Some(ct) = content_type_id(state, target.content_type()).await? else { return Ok(false) };
    let objects = match kind {
        Kind::Film => vec![media_id],
        kind => episodes_in_order(state, kind, media_id).await?,
    };
    if objects.is_empty() {
        return Ok(false);
    }
    let (done,): (i64,) = sqlx::query_as(
        "SELECT count(DISTINCT object_id) FROM core_riprendivideo WHERE utente_id = $1 AND content_type_id = $2 AND completed AND object_id = ANY($3)",
    )
    .bind(profilo)
    .bind(ct)
    .bind(&objects)
    .fetch_one(&state.pg)
    .await?;
    Ok(done as usize == objects.len())
}

/// `POST /api/visto/` con `tipo` (film|anime|serietv) e `visto` (true = segna, false = togli), più:
/// - `episodio` (e `speciale`) per un solo episodio o speciale;
/// - altrimenti `id` o `slug` del film, o del titolo intero (tutti gli episodi, non gli speciali).
///
/// → `{ visto, titolo_visto, url, contenuti }`: `titolo_visto` dice se ora il titolo è visto per intero.
pub async fn mark(State(state): State<AppState>, RequireUser(viewer): RequireUser, JsonOrForm(body): JsonOrForm<MarkBody>) -> AppResult<Json<Value>> {
    let profilo = viewer.profilo_id.ok_or(AppError::NotFound)?;
    let kind = Kind::from_path(&body.tipo).ok_or_else(|| AppError::BadRequest("Tipo non valido.".into()))?;
    cache::rate_limit(&state, &format!("visto:{profilo}"), 60, 60).await?;

    let (target, media_id, slug, objects) = match body.episodio {
        Some(episode) => {
            let target = target(&body.tipo, body.speciale)?;
            if target == Target::Film {
                return Err(AppError::BadRequest("I film non hanno episodi.".into()));
            }
            let (media_id, slug) = title_of_episode(&state, target, episode).await?.ok_or(AppError::NotFound)?;
            (target, media_id, slug, vec![episode])
        }
        None => {
            let slug = body.slug.as_deref().map(str::trim).filter(|s| !s.is_empty());
            if body.id.is_none() && slug.is_none() {
                return Err(AppError::BadRequest("Indica il titolo o l'episodio.".into()));
            }
            let row: Option<(i32, Option<String>)> = sqlx::query_as(&format!(
                "SELECT id, slug FROM {} WHERE (id = $1 OR slug = $2) AND NOT bozza ORDER BY (id = $1) DESC LIMIT 1",
                kind.table()
            ))
            .bind(body.id.unwrap_or(-1))
            .bind(slug.unwrap_or_default())
            .fetch_optional(&state.pg)
            .await?;
            let (media_id, slug) = row.ok_or(AppError::NotFound)?;
            match kind {
                Kind::Film => (Target::Film, media_id, slug, vec![media_id]),
                kind => (Target::Episode(kind), media_id, slug, episodes_in_order(&state, kind, media_id).await?),
            }
        }
    };
    if objects.is_empty() {
        return Err(AppError::BadRequest("Questo titolo non ha ancora episodi.".into()));
    }
    let ct = content_type_id(&state, target.content_type()).await?.ok_or(AppError::NotFound)?;

    let mut tx = state.pg.begin().await?;
    // Come per l'avanzamento: due modifiche insieme dallo stesso utente non creano righe doppie
    sqlx::query("SELECT pg_advisory_xact_lock(hashtext($1))")
        .bind(format!("visto:{profilo}"))
        .execute(&mut *tx)
        .await?;
    if body.visto {
        // Righe nuove nell'ordine di visione: l'id più alto resta l'ultima cosa "guardata", e
        // "Continua a guardare" propone l'episodio dopo. Il punto a cui si era arrivati resta.
        sqlx::query(
            r#"WITH old AS (
                   DELETE FROM core_riprendivideo WHERE utente_id = $1 AND content_type_id = $2 AND object_id = ANY($3)
                   RETURNING object_id, tempo, "videoDuration"
               ), kept AS (
                   SELECT DISTINCT ON (object_id) object_id, tempo, "videoDuration" FROM old ORDER BY object_id, tempo DESC NULLS LAST
               )
               INSERT INTO core_riprendivideo (object_id, tempo, content_type_id, utente_id, completed, "completedPercentage", "videoDuration")
               SELECT o.id, kept.tempo, $2, $1, true, 100, kept."videoDuration"
               FROM unnest($3::int[]) WITH ORDINALITY AS o(id, n) LEFT JOIN kept ON kept.object_id = o.id
               ORDER BY o.n"#,
        )
        .bind(profilo)
        .bind(ct)
        .bind(&objects)
        .execute(&mut *tx)
        .await?;
    } else {
        sqlx::query("DELETE FROM core_riprendivideo WHERE utente_id = $1 AND content_type_id = $2 AND object_id = ANY($3)")
            .bind(profilo)
            .bind(ct)
            .bind(&objects)
            .execute(&mut *tx)
            .await?;
    }
    tx.commit().await?;
    if body.visto {
        super::badges::after_action(&state, Some(profilo)).await;
    }

    let titolo_visto = match target {
        Target::Special => title_watched(&state, profilo, kind, media_id).await?,
        _ if objects.len() > 1 || kind == Kind::Film => body.visto,
        _ => title_watched(&state, profilo, kind, media_id).await?,
    };
    Ok(Json(json!({
        "visto": body.visto,
        "titolo_visto": titolo_visto,
        "url": kind.absolute_url(slug.as_deref().unwrap_or_default()),
        "contenuti": objects.len(),
    })))
}

/// Slug e "quando" (id della riga più recente) dei titoli visti per intero di un tipo.
async fn watched_slugs(state: &AppState, profilo: i32, kind: Kind) -> AppResult<Vec<(Option<String>, i32)>> {
    let target = match kind {
        Kind::Film => Target::Film,
        kind => Target::Episode(kind),
    };
    let Some(ct) = content_type_id(state, target.content_type()).await? else { return Ok(Vec::new()) };
    let sql = match kind.season_tables() {
        // Solo i titoli in cui l'utente ha visto almeno un episodio: non si scorre tutto il catalogo
        Some(t) => format!(
            r#"SELECT m.slug, max(r.id) FROM {m} m
               JOIN {s} s ON s.{fk} = m.id JOIN {e} e ON e.stagione_id = s.id
               LEFT JOIN core_riprendivideo r ON r.object_id = e.id AND r.content_type_id = $1 AND r.utente_id = $2 AND r.completed
               WHERE NOT m.bozza AND m.id IN (
                   SELECT s2.{fk} FROM core_riprendivideo r2 JOIN {e} e2 ON e2.id = r2.object_id JOIN {s} s2 ON s2.id = e2.stagione_id
                   WHERE r2.utente_id = $2 AND r2.content_type_id = $1 AND r2.completed)
               GROUP BY m.id
               HAVING count(DISTINCT r.object_id) = count(DISTINCT e.id)"#,
            m = kind.table(),
            s = t.seasons,
            e = t.episodes,
            fk = t.season_fk
        ),
        None => format!(
            r#"SELECT m.slug, max(r.id) FROM {m} m JOIN core_riprendivideo r ON r.object_id = m.id AND r.content_type_id = $1 AND r.utente_id = $2
               WHERE r.completed AND NOT m.bozza GROUP BY m.id"#,
            m = kind.table()
        ),
    };
    Ok(sqlx::query_as(&sql).bind(ct).bind(profilo).fetch_all(&state.pg).await?)
}

/// `GET /api/visti/` → `{ visti: [url], preferiti: [url] }`, dal più recente: i titoli visti per
/// intero e i preferiti di chi ha fatto l'accesso.
pub async fn list(State(state): State<AppState>, RequireUser(viewer): RequireUser) -> AppResult<Json<Value>> {
    let profilo = viewer.profilo_id.ok_or(AppError::NotFound)?;
    let mut watched: Vec<(i32, String)> = Vec::new();
    let mut favorites: Vec<(i32, String)> = Vec::new();
    for kind in Kind::ALL {
        for (slug, at) in watched_slugs(&state, profilo, kind).await? {
            watched.push((at, kind.absolute_url(slug.as_deref().unwrap_or_default())));
        }
        let (table, fk) = kind.favorites_table();
        let rows: Vec<(Option<String>, i32)> = sqlx::query_as(&format!(
            "SELECT m.slug, f.id FROM {table} f JOIN {m} m ON m.id = f.{fk} WHERE f.profilo_id = $1 AND NOT m.bozza",
            m = kind.table()
        ))
        .bind(profilo)
        .fetch_all(&state.pg)
        .await?;
        favorites.extend(rows.into_iter().map(|(slug, at)| (at, kind.absolute_url(slug.as_deref().unwrap_or_default()))));
    }
    let newest_first = |mut list: Vec<(i32, String)>| -> Vec<String> {
        list.sort_by(|a, b| b.0.cmp(&a.0));
        list.into_iter().take(LIST_LIMIT).map(|(_, url)| url).collect()
    };
    Ok(Json(json!({ "visti": newest_first(watched), "preferiti": newest_first(favorites) })))
}
