//! Nuovi episodi dei titoli nei Preferiti.
//!
//! Gli episodi non hanno una data di inserimento, ma gli id crescono: per ogni (profilo, titolo)
//! `lc_episode_marks` ricorda l'id più alto già "visto" negli avvisi. Sono nuovi gli episodi
//! disponibili (con un link) oltre quel segno e oltre l'ultimo episodio guardato del titolo.
//! Un titolo aggiunto ai Preferiti parte senza avvisi: il segno si mette all'episodio più recente.

use axum::{extract::State, http::StatusCode, Json};
use serde::Deserialize;
use serde_json::{json, Value};

use crate::{
    auth::RequireUser,
    catalog::kind::Kind,
    error::{AppError, AppResult},
    fmt,
    state::AppState,
    util::JsonOrForm,
};

use super::profile::content_type_id;

/// Titoli mostrati al massimo negli avvisi.
const LIMIT: usize = 20;

/// Crea la tabella dei segni all'avvio, se manca (idempotente, come le altre tabelle di questo
/// backend: lo schema di Django sta in `migrations/`).
pub async fn ensure_schema(state: &AppState) -> AppResult<()> {
    sqlx::query(
        r#"CREATE TABLE IF NOT EXISTS lc_episode_marks (
               profilo_id integer NOT NULL,
               kind text NOT NULL,
               media_id integer NOT NULL,
               ultimo_episodio integer NOT NULL,
               PRIMARY KEY (profilo_id, kind, media_id)
           )"#,
    )
    .execute(&state.pg)
    .await?;
    Ok(())
}

/// Episodi disponibili dei preferiti del profilo `$1`: `(media_id, id, stagione, numero)`.
/// Disponibile = con un link del sito.
fn available_sql(kind: Kind) -> String {
    let t = kind.season_tables().expect("episodi solo per anime e serie");
    let (fav, fav_fk) = kind.favorites_table();
    format!(
        r#"SELECT s.{sfk} AS media_id, e.id, s.numero_stagione, e.numero_episodio
           FROM {e} e
           JOIN {s} s ON s.id = e.stagione_id
           JOIN {m} m ON m.id = s.{sfk} AND NOT m.bozza
           JOIN {fav} f ON f.{fav_fk} = s.{sfk} AND f.profilo_id = $1
           WHERE s.numero_stagione > 0
             AND e.streaming_link <> ''"#,
        e = t.episodes,
        s = t.seasons,
        m = kind.table(),
        sfk = t.season_fk,
    )
}

/// Segna come già visto l'episodio più recente dei preferiti che non hanno ancora un segno.
async fn ensure_marks(state: &AppState, profilo: i32, kind: Kind) -> AppResult<()> {
    let (fav, fav_fk) = kind.favorites_table();
    sqlx::query(&format!(
        r#"WITH avail AS ({avail})
           INSERT INTO lc_episode_marks (profilo_id, kind, media_id, ultimo_episodio)
           SELECT $1, '{kind}', f.{fav_fk}, COALESCE((SELECT MAX(a.id) FROM avail a WHERE a.media_id = f.{fav_fk}), 0)
           FROM {fav} f WHERE f.profilo_id = $1
           ON CONFLICT DO NOTHING"#,
        avail = available_sql(kind),
        kind = kind.path(),
    ))
    .bind(profilo)
    .execute(&state.pg)
    .await?;
    Ok(())
}

/// `GET /api/novita/` → `{"totale": n, "elementi": [...]}`: i preferiti con episodi nuovi, ognuno
/// con il primo episodio nuovo da guardare.
pub async fn list(State(state): State<AppState>, RequireUser(viewer): RequireUser) -> AppResult<Json<Value>> {
    let profilo = viewer.profilo_id.ok_or(AppError::NotFound)?;
    let media = &state.cfg.media_base_url;
    let mut items: Vec<(i32, Value)> = Vec::new();
    for kind in [Kind::Anime, Kind::SerieTv] {
        ensure_marks(&state, profilo, kind).await?;
        let Some(ct) = content_type_id(&state, kind.content_types().1.expect("episodi")).await? else { continue };
        #[allow(clippy::type_complexity)]
        let rows: Vec<(i32, String, String, Option<String>, i64, i32, i32, i32)> = sqlx::query_as(&format!(
            r#"WITH avail AS ({avail}),
               soglia AS (
                   SELECT k.media_id, GREATEST(k.ultimo_episodio, COALESCE(MAX(r.object_id), 0)) AS id
                   FROM lc_episode_marks k
                   LEFT JOIN avail w ON w.media_id = k.media_id
                   LEFT JOIN core_riprendivideo r ON r.utente_id = $1 AND r.content_type_id = $2 AND r.object_id = w.id
                   WHERE k.profilo_id = $1 AND k.kind = '{kind}'
                   GROUP BY k.media_id, k.ultimo_episodio
               ),
               nuovi AS (
                   SELECT a.*, COUNT(*) OVER (PARTITION BY a.media_id) AS quanti,
                          ROW_NUMBER() OVER (PARTITION BY a.media_id ORDER BY a.numero_stagione, a.numero_episodio, a.id) AS ordine
                   FROM avail a JOIN soglia q ON q.media_id = a.media_id AND a.id > q.id
               )
               SELECT m.id, m.titolo, m.slug, m.immagine_poster, n.quanti, n.id, n.numero_stagione, n.numero_episodio
               FROM nuovi n JOIN {m} m ON m.id = n.media_id
               WHERE n.ordine = 1
               ORDER BY n.id DESC"#,
            avail = available_sql(kind),
            kind = kind.path(),
            m = kind.table(),
        ))
        .bind(profilo)
        .bind(ct)
        .fetch_all(&state.pg)
        .await?;
        for (id, titolo, slug, poster, quanti, episodio, stagione, numero) in rows {
            let item = json!({
                "tipo": kind.path(),
                "id": id,
                "titolo": titolo,
                "url": kind.absolute_url(&slug),
                "href": format!("/guarda/{}/{}?e={episodio}", kind.path(), slug),
                "poster": fmt::media_url(media, poster.as_deref()),
                "nuovi": quanti,
                "etichetta": format!("S{stagione} · E{numero}"),
            });
            items.push((episodio, item));
        }
    }
    // I più recenti prima, fra anime e serie insieme
    items.sort_by(|a, b| b.0.cmp(&a.0));
    let total = items.len();
    let items: Vec<Value> = items.into_iter().take(LIMIT).map(|(_, v)| v).collect();
    Ok(Json(json!({ "totale": total, "elementi": items })))
}

#[derive(Deserialize)]
pub struct ReadBody {
    /// Senza tipo e id: tutti i preferiti
    tipo: Option<String>,
    id: Option<i32>,
}

/// `POST /api/novita/lette/` `{tipo?, id?}`: gli avvisi di un titolo (o di tutti) spariscono fino
/// al prossimo episodio.
pub async fn mark_read(State(state): State<AppState>, RequireUser(viewer): RequireUser, JsonOrForm(body): JsonOrForm<ReadBody>) -> AppResult<StatusCode> {
    let profilo = viewer.profilo_id.ok_or(AppError::NotFound)?;
    let kinds = match body.tipo.as_deref() {
        None | Some("") => vec![Kind::Anime, Kind::SerieTv],
        Some(tipo) => match Kind::from_path(tipo) {
            Some(kind @ (Kind::Anime | Kind::SerieTv)) => vec![kind],
            _ => return Err(AppError::BadRequest("Tipo non valido.".into())),
        },
    };
    for kind in kinds {
        ensure_marks(&state, profilo, kind).await?;
        sqlx::query(&format!(
            r#"WITH avail AS ({avail})
               UPDATE lc_episode_marks k
               SET ultimo_episodio = GREATEST(k.ultimo_episodio, (SELECT COALESCE(MAX(a.id), 0) FROM avail a WHERE a.media_id = k.media_id))
               WHERE k.profilo_id = $1 AND k.kind = '{kind}' AND ($2::integer IS NULL OR k.media_id = $2)"#,
            avail = available_sql(kind),
            kind = kind.path(),
        ))
        .bind(profilo)
        .bind(body.id)
        .execute(&state.pg)
        .await?;
    }
    Ok(StatusCode::NO_CONTENT)
}
