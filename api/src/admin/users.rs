//! Gestione degli utenti dall'area admin: elenco con ricerca e filtro dei sospetti, sospensione dai
//! commenti, blocco dell'accesso ed eliminazione definitiva dell'account.
//!
//! L'eliminazione segue le chiavi esterne del database invece di un elenco fisso di tabelle: lo schema
//! viene da Django e in produzione può avere tabelle in più. Le righe che dipendono dall'utente con una
//! colonna obbligatoria si cancellano (a cascata), quelle con una colonna facoltativa restano con il
//! riferimento vuoto (es. le segnalazioni dei titoli). L'anteprima esegue la stessa eliminazione in una
//! transazione annullata, quindi i numeri mostrati sono esattamente quelli che verranno cancellati.

use std::collections::BTreeMap;

use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    Json,
};
use chrono::{DateTime, Duration, Utc};
use serde::{Deserialize, Serialize};
use sqlx::PgConnection;

use crate::{
    auth::{self, RequireStaff, Viewer},
    cache,
    catalog::kind::Kind,
    community::comments::uploaded_images,
    error::{AppError, AppResult},
    fmt,
    state::AppState,
    util::JsonOrForm,
};

const PAGE_SIZE: i64 = 50;
/// Sospensione più lunga che si può dare a tempo (oltre: senza scadenza).
const MAX_SUSPENSION_DAYS: i64 = 3650;
/// Profondità massima delle dipendenze seguite durante l'eliminazione.
const MAX_DEPTH: usize = 6;
/// Tabelle da cancellare anche se il riferimento all'utente è facoltativo.
const ALWAYS_DELETE: [&str; 1] = ["core_notifiche"];

// ---------- Elenco ----------

#[derive(Debug, Deserialize)]
pub struct ListQuery {
    #[serde(default)]
    q: String,
    #[serde(default)]
    filtro: String,
    #[serde(default)]
    pagina: Option<i64>,
}

#[derive(Debug, sqlx::FromRow)]
struct UserRowDb {
    id: i32,
    username: String,
    email: String,
    staff: bool,
    is_active: bool,
    date_joined: DateTime<Utc>,
    last_login: Option<DateTime<Utc>>,
    avatar: Option<String>,
    banned: bool,
    banned_until: Option<DateTime<Utc>>,
    ban_reason: Option<String>,
    comments: i64,
    link_comments: i64,
    views: i64,
    first_comment: Option<DateTime<Utc>>,
    specials: Vec<String>,
    video: Option<String>,
    total: i64,
}

#[derive(Debug, Serialize)]
struct UserOut {
    id: i32,
    username: String,
    email: String,
    is_staff: bool,
    attivo: bool,
    avatar: Option<String>,
    registrato: String,
    ultimo_accesso: Option<String>,
    commenti: i64,
    visioni: i64,
    /// Sospeso dai commenti (adesso).
    sospeso: bool,
    sospeso_fino: Option<String>,
    motivo_sospensione: Option<String>,
    /// Perché l'account sembra un bot (vuoto = niente di strano).
    segnali: Vec<&'static str>,
    /// Badge speciali assegnati a mano.
    badge_speciali: Vec<String>,
    /// Sfondo video dei commenti.
    sfondo_video: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct ListOut {
    totale: i64,
    pagina: i64,
    pagine: i64,
    results: Vec<UserOut>,
}

/// Commenti dei tre tipi, una riga per commento: `(utente_id, commento, data_commento)`.
fn all_comments_sql() -> String {
    Kind::ALL
        .iter()
        .map(|k| format!("SELECT utente_id, commento, data_commento FROM {}", k.comments_table()))
        .collect::<Vec<_>>()
        .join(" UNION ALL ")
}

/// Segnali usati sia per il filtro (in SQL) sia per le etichette (in Rust): tenerli allineati.
const LINKS_SQL: &str = "x.link_comments > 0";
const SILENT_SQL: &str = "(x.views = 0 AND x.comments >= 3)";
const RUSHED_SQL: &str = "(x.views = 0 AND x.first_comment < x.date_joined + interval '3 minutes')";

fn signals(row: &UserRowDb) -> Vec<&'static str> {
    let mut out = Vec::new();
    if row.link_comments > 0 {
        out.push("Link nei commenti");
    }
    if row.views == 0 && row.comments >= 3 {
        out.push("Commenta senza guardare niente");
    }
    if row.views == 0 && row.first_comment.is_some_and(|c| c < row.date_joined + Duration::minutes(3)) {
        out.push("Ha commentato appena registrato");
    }
    out
}

/// `GET /api/admin/utenti/?q=&filtro=tutti|sospetti|sospesi|bloccati|staff&pagina=1`
pub async fn list(State(state): State<AppState>, RequireStaff(_): RequireStaff, Query(query): Query<ListQuery>) -> AppResult<Json<ListOut>> {
    let filter = match query.filtro.as_str() {
        "" | "tutti" => "true".to_string(),
        "sospetti" => format!("NOT x.staff AND ({LINKS_SQL} OR {SILENT_SQL} OR {RUSHED_SQL})"),
        "sospesi" => "x.banned AND (x.banned_until IS NULL OR x.banned_until > now())".to_string(),
        "bloccati" => "NOT x.is_active".to_string(),
        "staff" => "x.staff".to_string(),
        _ => return Err(AppError::BadRequest("Filtro non valido.".into())),
    };
    let page = query.pagina.unwrap_or(1).max(1);
    let sql = format!(
        r#"WITH c AS (
               SELECT utente_id, count(*) AS n, min(data_commento) AS first,
                      count(*) FILTER (WHERE regexp_replace(commento, '\[img\].*?\[/img\]', '', 'gi') ~* '(https?://|www\.)') AS links
               FROM ({comments}) all_comments GROUP BY utente_id
           ), v AS (
               SELECT utente_id, count(*) AS n FROM core_riprendivideo GROUP BY utente_id
           ), x AS (
               SELECT u.id, u.username, u.email, (u.is_staff OR u.is_superuser) AS staff, u.is_active, u.date_joined, u.last_login,
                      p.immagine_profilo AS avatar, coalesce(p.is_banned, false) AS banned, p.banned_until, p.ban_reason,
                      coalesce(c.n, 0) AS comments, coalesce(c.links, 0) AS link_comments, coalesce(v.n, 0) AS views,
                      c.first AS first_comment,
                      ARRAY(SELECT b.badge FROM lc_badges b WHERE b.profilo_id = p.id AND b.badge = ANY($4) ORDER BY b.badge) AS specials,
                      (SELECT cp.immagine_animata FROM core_commentoprofilo cp WHERE cp.id = p.commento_immagine_id) AS video
               FROM auth_user u
               LEFT JOIN core_profilo p ON p.user_id = u.id
               LEFT JOIN c ON c.utente_id = p.id
               LEFT JOIN v ON v.utente_id = p.id
               WHERE $1 = '' OR u.username ILIKE '%' || $1 || '%' OR u.email ILIKE '%' || $1 || '%'
           )
           SELECT x.*, count(*) OVER () AS total FROM x
           WHERE {filter}
           ORDER BY x.date_joined DESC, x.id DESC
           LIMIT $2 OFFSET $3"#,
        comments = all_comments_sql(),
    );
    let search = query.q.trim().replace('\\', "\\\\").replace('%', "\\%").replace('_', "\\_");
    let rows: Vec<UserRowDb> = sqlx::query_as(&sql)
        .bind(&search)
        .bind(PAGE_SIZE)
        .bind((page - 1) * PAGE_SIZE)
        .bind(crate::community::badges::ASSIGNABLE.to_vec())
        .fetch_all(&state.pg)
        .await?;
    let total = rows.first().map_or(0, |r| r.total);
    let tz = state.cfg.timezone;
    let now = Utc::now();
    let results = rows
        .into_iter()
        .map(|row| {
            let segnali = if row.staff { Vec::new() } else { signals(&row) };
            let sospeso = row.banned && row.banned_until.is_none_or(|u| u > now);
            UserOut {
                id: row.id,
                is_staff: row.staff,
                attivo: row.is_active,
                avatar: fmt::media_url(&state.cfg.media_base_url, row.avatar.as_deref()),
                registrato: fmt::datetime(row.date_joined, tz),
                ultimo_accesso: row.last_login.map(|d| fmt::datetime(d, tz)),
                commenti: row.comments,
                visioni: row.views,
                sospeso,
                sospeso_fino: row.banned_until.filter(|_| sospeso).map(|d| fmt::datetime(d, tz)),
                motivo_sospensione: row.ban_reason.filter(|r| sospeso && !r.trim().is_empty()),
                segnali,
                badge_speciali: row.specials,
                sfondo_video: fmt::media_url(&state.cfg.media_base_url, row.video.as_deref()),
                username: row.username,
                email: row.email,
            }
        })
        .collect();
    Ok(Json(ListOut { totale: total, pagina: page, pagine: (total + PAGE_SIZE - 1) / PAGE_SIZE, results }))
}

// ---------- Azioni ----------

/// Account su cui lo staff può agire: non il proprio e non quelli dello staff.
struct Target {
    username: String,
    profilo_id: Option<i32>,
}

async fn target(state: &AppState, viewer: &Viewer, id: i32) -> AppResult<Target> {
    let row: Option<(String, bool, Option<i32>)> = sqlx::query_as(
        "SELECT u.username, (u.is_staff OR u.is_superuser), p.id FROM auth_user u LEFT JOIN core_profilo p ON p.user_id = u.id WHERE u.id = $1",
    )
    .bind(id)
    .fetch_optional(&state.pg)
    .await?;
    let (username, staff, profilo_id) = row.ok_or(AppError::NotFound)?;
    if id == viewer.user_id {
        return Err(AppError::Denied("Non puoi farlo sul tuo account.".into()));
    }
    if staff {
        return Err(AppError::Denied("Gli account dello staff non si modificano da qui.".into()));
    }
    Ok(Target { username, profilo_id })
}

/// Chiude tutte le sessioni dell'utente (i token delle app e del sito).
async fn revoke_tokens(conn: &mut PgConnection, user_id: i32) -> AppResult<Vec<String>> {
    let keys: Vec<(String,)> = sqlx::query_as("DELETE FROM authtoken_token WHERE user_id = $1 RETURNING key")
        .bind(user_id)
        .fetch_all(&mut *conn)
        .await?;
    Ok(keys.into_iter().map(|(k,)| k).collect())
}

async fn forget_tokens(state: &AppState, keys: &[String]) {
    for key in keys {
        auth::forget_token(state, key).await;
    }
}

#[derive(Debug, Deserialize)]
pub struct SuspendBody {
    /// Giorni di sospensione; assente o 0 = finché non la si toglie.
    #[serde(default)]
    giorni: Option<i64>,
    #[serde(default)]
    motivo: String,
}

/// `POST /api/admin/utenti/{id}/sospensione/`: niente commenti, segnalazioni né immagini fino alla scadenza.
pub async fn suspend(
    State(state): State<AppState>,
    RequireStaff(viewer): RequireStaff,
    Path(id): Path<i32>,
    JsonOrForm(body): JsonOrForm<SuspendBody>,
) -> AppResult<StatusCode> {
    let t = target(&state, &viewer, id).await?;
    let profilo = t.profilo_id.ok_or(AppError::NotFound)?;
    let until = match body.giorni.unwrap_or(0) {
        0 => None,
        days if (1..=MAX_SUSPENSION_DAYS).contains(&days) => Some(Utc::now() + Duration::days(days)),
        _ => return Err(AppError::field("giorni", "Durata non valida.")),
    };
    let reason = body.motivo.trim().chars().take(300).collect::<String>();
    sqlx::query("UPDATE core_profilo SET is_banned = true, banned_until = $1, ban_reason = $2 WHERE id = $3")
        .bind(until)
        .bind(&reason)
        .bind(profilo)
        .execute(&state.pg)
        .await?;
    tracing::info!(utente = %t.username, staff = %viewer.username, ?until, "utente sospeso dai commenti");
    Ok(StatusCode::NO_CONTENT)
}

/// `DELETE /api/admin/utenti/{id}/sospensione/`
pub async fn unsuspend(State(state): State<AppState>, RequireStaff(viewer): RequireStaff, Path(id): Path<i32>) -> AppResult<StatusCode> {
    let t = target(&state, &viewer, id).await?;
    let profilo = t.profilo_id.ok_or(AppError::NotFound)?;
    sqlx::query("UPDATE core_profilo SET is_banned = false, banned_until = NULL, ban_reason = NULL WHERE id = $1")
        .bind(profilo)
        .execute(&state.pg)
        .await?;
    tracing::info!(utente = %t.username, staff = %viewer.username, "sospensione tolta");
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Debug, Deserialize)]
pub struct AccessBody {
    attivo: bool,
}

/// `POST /api/admin/utenti/{id}/accesso/` con `attivo`: bloccare chiude anche le sessioni aperte.
pub async fn set_access(
    State(state): State<AppState>,
    RequireStaff(viewer): RequireStaff,
    Path(id): Path<i32>,
    JsonOrForm(body): JsonOrForm<AccessBody>,
) -> AppResult<StatusCode> {
    let t = target(&state, &viewer, id).await?;
    let mut tx = state.pg.begin().await?;
    sqlx::query("UPDATE auth_user SET is_active = $1 WHERE id = $2").bind(body.attivo).bind(id).execute(&mut *tx).await?;
    let keys = if body.attivo { Vec::new() } else { revoke_tokens(&mut tx, id).await? };
    tx.commit().await?;
    forget_tokens(&state, &keys).await;
    // Profilo pubblico e commenti nelle pagine dei titoli
    cache::invalidate_catalog(&state).await;
    tracing::info!(utente = %t.username, staff = %viewer.username, attivo = body.attivo, "accesso dell'utente cambiato");
    Ok(StatusCode::NO_CONTENT)
}

// ---------- Eliminazione ----------

#[derive(Debug, Serialize)]
struct CountOut {
    voce: &'static str,
    righe: u64,
}

#[derive(Debug, Serialize)]
pub struct DeletionOut {
    username: String,
    voci: Vec<CountOut>,
    immagini: usize,
}

/// Nome leggibile di una tabella nel riepilogo (`None` = non mostrarla).
fn label(table: &str) -> Option<&'static str> {
    let name = table.trim_matches('"');
    Some(match name {
        "auth_user" => "Account",
        "core_profilo" | "authtoken_token" => return None,
        "Film_commento" | "Anime_commentoanime" | "SerieTV_commentoserietv" => "Commenti",
        "core_riprendivideo" => "Cronologia di visione",
        "core_relazioneamici" => "Amicizie",
        "core_notifiche" => "Notifiche",
        "lc_comment_reports" => "Segnalazioni di commenti",
        "lc_episode_marks" => "Avvisi dei nuovi episodi",
        "lc_badges" => "Badge",
        "lc_premium_subscriptions" => "Abbonamenti Premium",
        "lc_badge_state" => return None,
        n if n.ends_with("_preferito") => "Preferiti",
        n if n.ends_with("_guarda_dopo") => "Da guardare",
        _ => "Altri dati",
    })
}

#[derive(Default)]
struct Purge {
    counts: BTreeMap<String, u64>,
}

impl Purge {
    fn add(&mut self, table: &str, rows: u64) {
        if rows > 0 {
            *self.counts.entry(table.to_string()).or_default() += rows;
        }
    }

    fn summary(&self) -> Vec<CountOut> {
        let mut grouped: Vec<CountOut> = Vec::new();
        for (table, rows) in &self.counts {
            let Some(voce) = label(table) else { continue };
            match grouped.iter_mut().find(|c| c.voce == voce) {
                Some(c) => c.righe += rows,
                None => grouped.push(CountOut { voce, righe: *rows }),
            }
        }
        // "Account" per primo, "Altri dati" per ultimo, il resto dal più numeroso
        grouped.sort_by_key(|c| (c.voce != "Account", c.voce == "Altri dati", std::cmp::Reverse(c.righe)));
        grouped
    }
}

/// Chiave esterna che punta a una tabella: `(tabella figlia, colonna, colonna puntata, obbligatoria)`.
type ForeignKey = (String, String, String, bool);

async fn foreign_keys(conn: &mut PgConnection, table: &str) -> AppResult<Vec<ForeignKey>> {
    Ok(sqlx::query_as(
        r#"SELECT c.conrelid::regclass::text, quote_ident(a.attname), quote_ident(r.attname), a.attnotnull
           FROM pg_constraint c
           JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
           JOIN pg_attribute r ON r.attrelid = c.confrelid AND r.attnum = c.confkey[1]
           WHERE c.contype = 'f' AND c.confrelid = $1::regclass AND cardinality(c.conkey) = 1
           ORDER BY 1, 2"#,
    )
    .bind(table)
    .fetch_all(&mut *conn)
    .await?)
}

/// Colonna della chiave primaria, se è una sola.
async fn primary_key(conn: &mut PgConnection, table: &str) -> AppResult<Option<String>> {
    let row: Option<(String,)> = sqlx::query_as(
        r#"SELECT quote_ident(a.attname) FROM pg_index i
           JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = i.indkey[0]
           WHERE i.indrelid = $1::regclass AND i.indisprimary AND i.indnatts = 1"#,
    )
    .bind(table)
    .fetch_optional(&mut *conn)
    .await?;
    Ok(row.map(|(c,)| c))
}

/// Cancella le righe `ids` (chiave primaria `pk`) di `table` e tutto ciò che ne dipende.
fn purge<'a>(
    conn: &'a mut PgConnection,
    purge_state: &'a mut Purge,
    table: String,
    pk: String,
    ids: Vec<i64>,
    depth: usize,
) -> std::pin::Pin<Box<dyn std::future::Future<Output = AppResult<()>> + Send + 'a>> {
    Box::pin(async move {
        if ids.is_empty() {
            return Ok(());
        }
        if depth > MAX_DEPTH {
            return Err(AppError::Internal(anyhow::anyhow!("dipendenze troppo profonde sotto {table}")));
        }
        for (child, column, referenced, required) in foreign_keys(conn, &table).await? {
            let parents = format!("SELECT {referenced} FROM {table} WHERE {pk} = ANY($1)");
            if !required && !ALWAYS_DELETE.contains(&child.trim_matches('"')) {
                sqlx::query(&format!("UPDATE {child} SET {column} = NULL WHERE {column} IN ({parents})"))
                    .bind(&ids)
                    .execute(&mut *conn)
                    .await?;
                continue;
            }
            match primary_key(conn, &child).await? {
                Some(child_pk) => {
                    let rows: Vec<(i64,)> = sqlx::query_as(&format!("SELECT {child_pk}::bigint FROM {child} WHERE {column} IN ({parents})"))
                        .bind(&ids)
                        .fetch_all(&mut *conn)
                        .await?;
                    let child_ids = rows.into_iter().map(|(id,)| id).collect();
                    purge(conn, purge_state, child.clone(), child_pk, child_ids, depth + 1).await?;
                }
                None => {
                    if !foreign_keys(conn, &child).await?.is_empty() {
                        return Err(AppError::Internal(anyhow::anyhow!("{child} non ha una chiave primaria semplice")));
                    }
                    let done = sqlx::query(&format!("DELETE FROM {child} WHERE {column} IN ({parents})"))
                        .bind(&ids)
                        .execute(&mut *conn)
                        .await?;
                    purge_state.add(&child, done.rows_affected());
                }
            }
        }
        let done = sqlx::query(&format!("DELETE FROM {table} WHERE {pk} = ANY($1)")).bind(&ids).execute(&mut *conn).await?;
        purge_state.add(&table, done.rows_affected());
        Ok(())
    })
}

/// Esegue l'eliminazione; con `commit = false` la annulla e restituisce solo il riepilogo.
async fn delete_account(state: &AppState, id: i32, t: &Target, commit: bool) -> AppResult<(DeletionOut, Vec<String>, Vec<String>)> {
    let mut tx = state.pg.begin().await?;
    let mut done = Purge::default();
    let mut images: Vec<String> = Vec::new();

    if let Some(profilo) = t.profilo_id {
        // Immagini del profilo che nessun altro profilo usa
        let own: Option<(Option<String>, Option<String>, Option<String>)> =
            sqlx::query_as("SELECT immagine_profilo, background_image, immagine_mini_profilo FROM core_profilo WHERE id = $1")
                .bind(profilo)
                .fetch_optional(&mut *tx)
                .await?;
        for path in own.into_iter().flat_map(|(a, b, c)| [a, b, c]).flatten().filter(|p| !p.trim().is_empty()) {
            let (shared,): (bool,) = sqlx::query_as(
                "SELECT EXISTS(SELECT 1 FROM core_profilo WHERE id <> $1 AND $2 IN (immagine_profilo, background_image, immagine_mini_profilo))",
            )
            .bind(profilo)
            .bind(&path)
            .fetch_one(&mut *tx)
            .await?;
            if !shared && !images.contains(&path) {
                images.push(path);
            }
        }
        for kind in Kind::ALL {
            let table = kind.comments_table();
            // Immagini caricate nei commenti
            let texts: Vec<(String,)> = sqlx::query_as(&format!("SELECT commento FROM {table} WHERE utente_id = $1"))
                .bind(profilo)
                .fetch_all(&mut *tx)
                .await?;
            for (text,) in texts {
                images.extend(uploaded_images(&text, &state.cfg.media_base_url));
            }
            // Le segnalazioni non hanno chiavi esterne: quelle sui suoi commenti vanno tolte a mano
            let r = sqlx::query(&format!(
                "DELETE FROM lc_comment_reports WHERE kind = $1 AND comment_id IN (SELECT id FROM {table} WHERE utente_id = $2)"
            ))
            .bind(kind.path())
            .bind(profilo)
            .execute(&mut *tx)
            .await?;
            done.add("lc_comment_reports", r.rows_affected());
        }
        // Sfondo video caricato dall'utente: la riga non ha chiavi verso il profilo, va tolta a mano
        images.extend(crate::community::video_background::detach(&mut tx, profilo).await?);
        for table in ["lc_comment_reports", "lc_episode_marks", "lc_badges", "lc_badge_state"] {
            let r = sqlx::query(&format!("DELETE FROM {table} WHERE profilo_id = $1")).bind(profilo).execute(&mut *tx).await?;
            done.add(table, r.rows_affected());
        }
    }

    let tokens: Vec<(String,)> = sqlx::query_as("SELECT key FROM authtoken_token WHERE user_id = $1").bind(id).fetch_all(&mut *tx).await?;
    purge(&mut *tx, &mut done, "auth_user".into(), "id".into(), vec![i64::from(id)], 0).await?;

    if commit {
        // Le chiavi esterne sono controllate qui: se manca qualcosa non si cancella niente
        tx.commit().await?;
    } else {
        tx.rollback().await?;
    }
    let images: Vec<String> = images.into_iter().filter(|p| super::images::is_managed(p)).collect();
    let out = DeletionOut { username: t.username.clone(), voci: done.summary(), immagini: images.len() };
    Ok((out, images, tokens.into_iter().map(|(k,)| k).collect()))
}

/// `GET /api/admin/utenti/{id}/eliminazione/`: cosa verrebbe cancellato, senza cancellare niente.
pub async fn deletion_preview(State(state): State<AppState>, RequireStaff(viewer): RequireStaff, Path(id): Path<i32>) -> AppResult<Json<DeletionOut>> {
    let t = target(&state, &viewer, id).await?;
    let (out, ..) = delete_account(&state, id, &t, false).await?;
    Ok(Json(out))
}

#[derive(Debug, Deserialize)]
pub struct DeleteBody {
    /// Username dell'account, riscritto per conferma.
    conferma: String,
}

/// `POST /api/admin/utenti/{id}/elimina/` con `conferma` = username: elimina l'account e tutto ciò che è suo.
pub async fn delete(
    State(state): State<AppState>,
    RequireStaff(viewer): RequireStaff,
    Path(id): Path<i32>,
    JsonOrForm(body): JsonOrForm<DeleteBody>,
) -> AppResult<Json<DeletionOut>> {
    let t = target(&state, &viewer, id).await?;
    if body.conferma.trim() != t.username {
        return Err(AppError::field("conferma", "Lo username non corrisponde."));
    }
    let (out, images, tokens) = delete_account(&state, id, &t, true).await?;
    forget_tokens(&state, &tokens).await;
    super::delete_managed(&state, images).await;
    cache::invalidate_catalog(&state).await;
    tracing::info!(utente = %t.username, staff = %viewer.username, "account eliminato");
    Ok(Json(out))
}

// ---------- Badge speciali ----------

#[derive(Debug, Deserialize)]
pub struct SpecialBody {
    badge: String,
    attivo: bool,
}

/// `POST /api/admin/utenti/{id}/badge/` con `badge` e `attivo`: assegna o toglie un badge speciale
/// (vale anche per lo staff e per il proprio account).
pub async fn set_special(
    State(state): State<AppState>,
    RequireStaff(viewer): RequireStaff,
    Path(id): Path<i32>,
    JsonOrForm(body): JsonOrForm<SpecialBody>,
) -> AppResult<StatusCode> {
    let row: Option<(i32, String)> =
        sqlx::query_as("SELECT p.id, u.username FROM auth_user u JOIN core_profilo p ON p.user_id = u.id WHERE u.id = $1")
            .bind(id)
            .fetch_optional(&state.pg)
            .await?;
    let (profilo, username) = row.ok_or(AppError::NotFound)?;
    crate::community::badges::set_special(&state, profilo, body.badge.trim(), body.attivo).await?;
    tracing::info!(utente = %username, staff = %viewer.username, badge = %body.badge, attivo = body.attivo, "badge speciale cambiato");
    Ok(StatusCode::NO_CONTENT)
}

/// `DELETE /api/admin/utenti/{id}/sfondo-video/`: toglie lo sfondo video dei commenti (moderazione).
pub async fn remove_video(State(state): State<AppState>, RequireStaff(viewer): RequireStaff, Path(id): Path<i32>) -> AppResult<StatusCode> {
    let t = target(&state, &viewer, id).await?;
    let profilo = t.profilo_id.ok_or(AppError::NotFound)?;
    crate::community::video_background::clear(&state, profilo).await?;
    tracing::info!(utente = %t.username, staff = %viewer.username, "sfondo video tolto dallo staff");
    Ok(StatusCode::NO_CONTENT)
}
