//! Segnalazioni dei commenti: gli utenti le inviano, lo staff le esamina nell'area admin.

use axum::{
    extract::{Path, State},
    http::StatusCode,
    Json,
};
use chrono::{DateTime, Utc};
use serde::Deserialize;
use serde_json::{json, Value};

use super::ensure_can_post;
use crate::{
    auth::{RequireStaff, RequireUser},
    cache,
    catalog::kind::Kind,
    error::{AppError, AppResult},
    fmt,
    state::AppState,
    util::JsonOrForm,
};

const REASONS: [&str; 4] = ["spam", "offensivo", "spoiler", "altro"];
/// Segnalazioni per utente ogni ora.
const REPORTS_PER_HOUR: u64 = 20;
/// Commenti mostrati nell'area admin.
const LIST_LIMIT: i64 = 100;

/// Crea la tabella all'avvio, se manca (come `news::ensure_schema`: niente migrazioni di Django).
/// Una riga per commento e utente: segnalare due volte non cambia il conteggio.
pub async fn ensure_schema(state: &AppState) -> AppResult<()> {
    sqlx::query(
        r#"CREATE TABLE IF NOT EXISTS lc_comment_reports (
               kind text NOT NULL,
               comment_id integer NOT NULL,
               profilo_id integer NOT NULL,
               motivo text NOT NULL,
               creato timestamptz NOT NULL DEFAULT now(),
               PRIMARY KEY (kind, comment_id, profilo_id)
           )"#,
    )
    .execute(&state.pg)
    .await?;
    Ok(())
}

#[derive(Debug, Deserialize)]
pub struct ReportBody {
    motivo: String,
}

/// `POST /api/{kind}/{slug}/commento/{id}/segnala/` con `motivo`.
pub async fn report(
    State(state): State<AppState>,
    RequireUser(viewer): RequireUser,
    Path((segment, slug, id)): Path<(String, String, i32)>,
    JsonOrForm(body): JsonOrForm<ReportBody>,
) -> AppResult<StatusCode> {
    let kind = Kind::from_path(&segment).ok_or(AppError::NotFound)?;
    let profilo = ensure_can_post(&state, &viewer).await?;
    if !REASONS.contains(&body.motivo.as_str()) {
        return Err(AppError::field("motivo", "Motivo non valido."));
    }
    let sql = format!(
        "SELECT c.utente_id FROM {} c JOIN {} m ON m.id = c.media_id WHERE c.id = $1 AND m.slug = $2",
        kind.comments_table(),
        kind.table()
    );
    let author: Option<(i32,)> = sqlx::query_as(&sql).bind(id).bind(&slug).fetch_optional(&state.pg).await?;
    if author.ok_or(AppError::NotFound)?.0 == profilo {
        return Err(AppError::Denied("Non puoi segnalare un tuo commento.".into()));
    }
    cache::rate_limit(&state, &format!("comment-report:{}", viewer.user_id), REPORTS_PER_HOUR, 3600).await?;
    sqlx::query("INSERT INTO lc_comment_reports (kind, comment_id, profilo_id, motivo) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING")
        .bind(kind.path())
        .bind(id)
        .bind(profilo)
        .bind(&body.motivo)
        .execute(&state.pg)
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

/// Toglie le segnalazioni di un commento (eliminato o giudicato regolare).
pub async fn clear(state: &AppState, kind: Kind, id: i32) -> AppResult<()> {
    sqlx::query("DELETE FROM lc_comment_reports WHERE kind = $1 AND comment_id = $2")
        .bind(kind.path())
        .bind(id)
        .execute(&state.pg)
        .await?;
    Ok(())
}

type ReportRow = (String, i32, String, DateTime<Utc>, String, String, Option<String>, i64, Vec<String>, DateTime<Utc>);

/// `GET /api/admin/commenti/segnalati/`: commenti segnalati, prima quelli con più segnalazioni.
pub async fn list(State(state): State<AppState>, RequireStaff(_): RequireStaff) -> AppResult<Json<Value>> {
    let union = Kind::ALL
        .iter()
        .map(|k| {
            format!(
                r#"SELECT '{p}' AS kind, c.id, c.commento, c.data_commento, u.username, m.titolo, m.slug, r.n, r.motivi, r.ultima
                   FROM (SELECT comment_id, count(*) AS n, array_agg(DISTINCT motivo) AS motivi, max(creato) AS ultima
                         FROM lc_comment_reports WHERE kind = '{p}' GROUP BY comment_id) r
                   JOIN {comments} c ON c.id = r.comment_id
                   JOIN {media} m ON m.id = c.media_id
                   JOIN core_profilo p ON p.id = c.utente_id
                   JOIN auth_user u ON u.id = p.user_id"#,
                p = k.path(),
                comments = k.comments_table(),
                media = k.table()
            )
        })
        .collect::<Vec<_>>()
        .join(" UNION ALL ");
    let rows: Vec<ReportRow> = sqlx::query_as(&format!("SELECT * FROM ({union}) t ORDER BY n DESC, ultima DESC LIMIT $1"))
        .bind(LIST_LIMIT)
        .fetch_all(&state.pg)
        .await?;
    let tz = state.cfg.timezone;
    let results: Vec<Value> = rows
        .into_iter()
        .filter_map(|(kind, id, commento, data, user, titolo, slug, n, motivi, ultima)| {
            let k = Kind::from_path(&kind)?;
            Some(json!({
                "tipo": k.path(),
                "id": id,
                "commento": commento,
                "data_commento": fmt::datetime(data, tz),
                "utente": user,
                "titolo": titolo,
                "url": k.absolute_url(slug.as_deref().unwrap_or_default()),
                "segnalazioni": n,
                "motivi": motivi,
                "ultima_segnalazione": fmt::datetime(ultima, tz),
            }))
        })
        .collect();
    Ok(Json(json!({ "results": results })))
}

/// `DELETE /api/admin/commenti/segnalati/{kind}/{id}/`: il commento resta, le segnalazioni no.
pub async fn dismiss(
    State(state): State<AppState>,
    RequireStaff(_): RequireStaff,
    Path((segment, id)): Path<(String, i32)>,
) -> AppResult<StatusCode> {
    let kind = Kind::from_path(&segment).ok_or(AppError::NotFound)?;
    clear(&state, kind, id).await?;
    Ok(StatusCode::NO_CONTENT)
}
