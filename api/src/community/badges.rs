//! Badge del profilo. Quelli a livelli (bronzo, argento, oro, platino) si guadagnano con i numeri che
//! il sito ha già: commenti, film ed episodi finiti, amicizie, anzianità. Quelli speciali li assegna lo
//! staff (Fondatore, Beta tester) o vengono dall'account (Staff).
//!
//! Un livello raggiunto non si perde (es. cancellando un commento). Il badge mostrato accanto al nome
//! nei commenti ("vetrina") è salvato già risolto in `lc_badge_state`, così le liste dei commenti lo
//! leggono senza ricalcolare niente.

use axum::{extract::State, Json};
use redis::AsyncCommands;
use serde::{Deserialize, Serialize};
use serde_json::json;

use crate::{
    auth::RequireUser,
    catalog::kind::Kind,
    error::{AppError, AppResult},
    state::AppState,
    util::JsonOrForm,
};

pub const TIERS: [&str; 4] = ["Bronzo", "Argento", "Oro", "Platino"];

pub struct Family {
    pub key: &'static str,
    pub name: &'static str,
    /// Cosa si conta, al singolare e al plurale (es. "commento", "commenti").
    pub unit: (&'static str, &'static str),
    pub thresholds: [i64; 4],
}

pub const FAMILIES: [Family; 5] = [
    Family { key: "commentatore", name: "Commentatore", unit: ("commento", "commenti"), thresholds: [1, 10, 50, 200] },
    Family { key: "cinefilo", name: "Cinefilo", unit: ("film finito", "film finiti"), thresholds: [5, 25, 100, 300] },
    Family { key: "maratoneta", name: "Maratoneta", unit: ("episodio finito", "episodi finiti"), thresholds: [25, 100, 500, 2000] },
    Family { key: "socievole", name: "Socievole", unit: ("amicizia", "amicizie"), thresholds: [1, 5, 15, 50] },
    Family { key: "veterano", name: "Veterano", unit: ("giorno", "giorni"), thresholds: [30, 182, 365, 1095] },
];

/// Badge speciali: `(chiave, nome, descrizione)`. "staff" viene dall'account, gli altri li assegna lo staff.
pub const SPECIALS: [(&str, &str, &str); 3] = [
    ("fondatore", "Fondatore", "Sul sito dai primi giorni"),
    ("beta", "Beta tester", "Ha provato le novità prima di tutti"),
    ("staff", "Staff", "Fa parte dello staff di Filasette"),
];
/// Speciali che lo staff può assegnare a mano.
pub const ASSIGNABLE: [&str; 2] = ["fondatore", "beta"];

/// Minimo di caratteri perché un commento conti (immagini escluse).
const MIN_COMMENT_CHARS: i32 = 20;
/// Ricalcolo al massimo ogni tanti secondi, salvo dopo un'azione che può far salire un badge.
const REFRESH_SECS: u64 = 60;

pub async fn ensure_schema(state: &AppState) -> AppResult<()> {
    sqlx::query(
        r#"CREATE TABLE IF NOT EXISTS lc_badges (
               profilo_id integer NOT NULL,
               badge text NOT NULL,
               livello smallint NOT NULL DEFAULT 0,
               ottenuto timestamptz NOT NULL DEFAULT now(),
               visto boolean NOT NULL DEFAULT false,
               PRIMARY KEY (profilo_id, badge)
           )"#,
    )
    .execute(&state.pg)
    .await?;
    sqlx::query(
        r#"CREATE TABLE IF NOT EXISTS lc_badge_state (
               profilo_id integer PRIMARY KEY,
               scelta text,
               vetrina text,
               aggiornato timestamptz NOT NULL DEFAULT now()
           )"#,
    )
    .execute(&state.pg)
    .await?;
    Ok(())
}

// ---------- Calcolo ----------

/// Numeri da cui dipendono i badge a livelli, nello stesso ordine di `FAMILIES`.
async fn counts(state: &AppState, profilo: i32) -> AppResult<([i64; 5], bool)> {
    let comments = Kind::ALL
        .iter()
        .map(|k| {
            format!(
                "(SELECT count(*) FROM {} WHERE utente_id = $1
                  AND char_length(btrim(regexp_replace(commento, '\\[img\\].*?\\[/img\\]', '', 'gi'))) >= {MIN_COMMENT_CHARS})",
                k.comments_table()
            )
        })
        .collect::<Vec<_>>()
        .join(" + ");
    let sql = format!(
        r#"SELECT {comments},
                  (SELECT count(*) FROM core_riprendivideo r JOIN django_content_type ct ON ct.id = r.content_type_id
                    WHERE r.utente_id = $1 AND r.completed AND ct.app_label = 'Film'),
                  (SELECT count(*) FROM core_riprendivideo r JOIN django_content_type ct ON ct.id = r.content_type_id
                    WHERE r.utente_id = $1 AND r.completed AND ct.app_label <> 'Film'),
                  (SELECT count(*) FROM core_relazioneamici a
                    WHERE a.mittente_id = $1
                      AND EXISTS(SELECT 1 FROM core_relazioneamici b WHERE b.mittente_id = a.destinatario_id AND b.destinatario_id = $1)),
                  floor(extract(epoch FROM now() - u.date_joined) / 86400)::bigint,
                  (u.is_staff OR u.is_superuser)
           FROM core_profilo p JOIN auth_user u ON u.id = p.user_id
           WHERE p.id = $1"#
    );
    let row: Option<(i64, i64, i64, i64, i64, bool)> = sqlx::query_as(&sql).bind(profilo).fetch_optional(&state.pg).await?;
    let (c, f, e, a, d, staff) = row.ok_or(AppError::NotFound)?;
    Ok(([c, f, e, a, d], staff))
}

fn tier_for(family: &Family, value: i64) -> i16 {
    family.thresholds.iter().filter(|t| value >= **t).count() as i16
}

/// Chiave mostrata nei commenti: `famiglia:livello` o la chiave dello speciale.
fn display_key(badge: &str, level: i16) -> String {
    if level > 0 {
        format!("{badge}:{level}")
    } else {
        badge.to_string()
    }
}

/// Badge in vetrina se l'utente non ne ha scelto uno: prima gli speciali, poi il livello più alto.
fn automatic(owned: &[(String, i16)]) -> Option<String> {
    for (key, ..) in SPECIALS {
        if owned.iter().any(|(b, _)| b == key) {
            return Some(key.to_string());
        }
    }
    FAMILIES
        .iter()
        .enumerate()
        .filter_map(|(i, f)| owned.iter().find(|(b, l)| b == f.key && *l > 0).map(|(b, l)| (*l, std::cmp::Reverse(i), b)))
        .max()
        .map(|(l, _, b)| display_key(b, l))
}

/// Aggiorna i badge del profilo. Con `force = false` non ricalcola se l'ha fatto da poco.
pub async fn refresh(state: &AppState, profilo: i32, force: bool) -> AppResult<()> {
    let key = format!("lc:badges:fresh:{profilo}");
    let mut redis = state.redis.clone();
    if !force {
        let fresh: Option<bool> = redis.set_nx(&key, 1).await.ok();
        if fresh == Some(false) {
            return Ok(());
        }
    }
    let _: Result<(), _> = redis.set_ex(&key, 1, REFRESH_SECS).await;

    let (values, staff) = counts(state, profilo).await?;
    for (family, value) in FAMILIES.iter().zip(values) {
        let level = tier_for(family, value);
        if level == 0 {
            continue;
        }
        sqlx::query(
            r#"INSERT INTO lc_badges (profilo_id, badge, livello) VALUES ($1, $2, $3)
               ON CONFLICT (profilo_id, badge) DO UPDATE SET livello = EXCLUDED.livello, ottenuto = now(), visto = false
               WHERE lc_badges.livello < EXCLUDED.livello"#,
        )
        .bind(profilo)
        .bind(family.key)
        .bind(level)
        .execute(&state.pg)
        .await?;
    }
    if staff {
        sqlx::query("INSERT INTO lc_badges (profilo_id, badge) VALUES ($1, 'staff') ON CONFLICT DO NOTHING")
            .bind(profilo)
            .execute(&state.pg)
            .await?;
    } else {
        sqlx::query("DELETE FROM lc_badges WHERE profilo_id = $1 AND badge = 'staff'").bind(profilo).execute(&state.pg).await?;
    }
    update_showcase(state, profilo).await
}

/// Ricalcola il badge in vetrina dalla scelta dell'utente e dai badge che ha.
async fn update_showcase(state: &AppState, profilo: i32) -> AppResult<()> {
    let owned: Vec<(String, i16)> = sqlx::query_as("SELECT badge, livello FROM lc_badges WHERE profilo_id = $1")
        .bind(profilo)
        .fetch_all(&state.pg)
        .await?;
    let (choice,): (Option<String>,) = sqlx::query_as("SELECT (SELECT scelta FROM lc_badge_state WHERE profilo_id = $1)")
        .bind(profilo)
        .fetch_one(&state.pg)
        .await?;
    let showcase = match choice.as_deref() {
        Some("nessuno") => None,
        Some(chosen) => match owned.iter().find(|(b, _)| b == chosen) {
            Some((b, l)) => Some(display_key(b, *l)),
            None => automatic(&owned),
        },
        None => automatic(&owned),
    };
    sqlx::query(
        r#"INSERT INTO lc_badge_state (profilo_id, vetrina, aggiornato) VALUES ($1, $2, now())
           ON CONFLICT (profilo_id) DO UPDATE SET vetrina = EXCLUDED.vetrina, aggiornato = now()"#,
    )
    .bind(profilo)
    .bind(showcase)
    .execute(&state.pg)
    .await?;
    Ok(())
}

/// Aggiorna i badge dopo un'azione che può farli salire, senza far fallire l'azione se qualcosa va storto.
pub async fn after_action(state: &AppState, profilo: Option<i32>) {
    if let Some(profilo) = profilo {
        if let Err(err) = refresh(state, profilo, true).await {
            tracing::warn!(profilo, %err, "badge non aggiornati");
        }
    }
}

// ---------- Bacheca ----------

#[derive(Debug, Serialize)]
pub struct FamilyOut {
    chiave: &'static str,
    nome: &'static str,
    /// 0 = non ancora ottenuto.
    livello: i16,
    livello_nome: Option<&'static str>,
    valore: i64,
    soglie: [i64; 4],
    unita: (&'static str, &'static str),
    ottenuto: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct SpecialOut {
    chiave: &'static str,
    nome: &'static str,
    descrizione: &'static str,
    ottenuto: String,
}

#[derive(Debug, Serialize)]
pub struct Board {
    famiglie: Vec<FamilyOut>,
    speciali: Vec<SpecialOut>,
    /// Chiave del badge mostrato accanto al nome.
    vetrina: Option<String>,
    /// Scelta dell'utente: chiave del badge, "nessuno" o assente (automatico).
    scelta: Option<String>,
    /// Lo sfondo video nei commenti è sbloccato (funzione Premium).
    sfondo_video: bool,
}

/// Bacheca completa del profilo (ricalcolata se non lo è da poco).
pub async fn board(state: &AppState, profilo: i32) -> AppResult<Board> {
    refresh(state, profilo, false).await?;
    let (values, _) = counts(state, profilo).await?;
    let owned: Vec<(String, i16, chrono::DateTime<chrono::Utc>)> =
        sqlx::query_as("SELECT badge, livello, ottenuto FROM lc_badges WHERE profilo_id = $1")
            .bind(profilo)
            .fetch_all(&state.pg)
            .await?;
    let state_row: Option<(Option<String>, Option<String>)> =
        sqlx::query_as("SELECT vetrina, scelta FROM lc_badge_state WHERE profilo_id = $1").bind(profilo).fetch_optional(&state.pg).await?;
    let (vetrina, scelta) = state_row.unwrap_or_default();
    let tz = state.cfg.timezone;
    let famiglie: Vec<FamilyOut> = FAMILIES
        .iter()
        .zip(values)
        .map(|(f, valore)| {
            let earned = owned.iter().find(|(b, ..)| b == f.key);
            let livello = earned.map_or(0, |(_, l, _)| *l);
            FamilyOut {
                chiave: f.key,
                nome: f.name,
                livello,
                livello_nome: (livello > 0).then(|| TIERS[livello as usize - 1]),
                valore,
                soglie: f.thresholds,
                unita: f.unit,
                ottenuto: earned.map(|(.., d)| crate::fmt::datetime(*d, tz)),
            }
        })
        .collect();
    let speciali = SPECIALS
        .iter()
        .filter_map(|(chiave, nome, descrizione)| {
            owned.iter().find(|(b, ..)| b == chiave).map(|(.., d)| SpecialOut { chiave, nome, descrizione, ottenuto: crate::fmt::datetime(*d, tz) })
        })
        .collect();
    let sfondo_video = crate::billing::premium_of_profilo(&state.pg, profilo).await?;
    Ok(Board { famiglie, speciali, vetrina, scelta, sfondo_video })
}

#[derive(Debug, Serialize)]
pub struct NewBadge {
    chiave: String,
    nome: &'static str,
    livello: i16,
    livello_nome: Option<&'static str>,
}

fn badge_name(key: &str) -> Option<&'static str> {
    FAMILIES.iter().find(|f| f.key == key).map(|f| f.name).or_else(|| SPECIALS.iter().find(|s| s.0 == key).map(|s| s.1))
}

/// Badge ottenuti che l'utente non ha ancora visto (per l'avviso nel sito).
pub async fn unseen(state: &AppState, profilo: i32) -> AppResult<Vec<NewBadge>> {
    refresh(state, profilo, false).await?;
    let rows: Vec<(String, i16)> = sqlx::query_as("SELECT badge, livello FROM lc_badges WHERE profilo_id = $1 AND NOT visto ORDER BY ottenuto, badge")
        .bind(profilo)
        .fetch_all(&state.pg)
        .await?;
    Ok(rows
        .into_iter()
        .filter_map(|(chiave, livello)| {
            let nome = badge_name(&chiave)?;
            Some(NewBadge { chiave, nome, livello, livello_nome: (livello > 0).then(|| TIERS[livello as usize - 1]) })
        })
        .collect())
}

// ---------- API ----------

fn my_profile(viewer: &crate::auth::Viewer) -> AppResult<i32> {
    viewer.profilo_id.ok_or(AppError::NotFound)
}

/// `GET /api/badge/`: la propria bacheca.
pub async fn mine(State(state): State<AppState>, RequireUser(viewer): RequireUser) -> AppResult<Json<Board>> {
    Ok(Json(board(&state, my_profile(&viewer)?).await?))
}

#[derive(Debug, Deserialize)]
pub struct ShowcaseBody {
    /// Chiave del badge, "nessuno" o vuoto per la scelta automatica.
    #[serde(default)]
    badge: String,
}

/// `POST /api/badge/vetrina/` con `badge`: il badge da mostrare accanto al nome.
pub async fn set_showcase(
    State(state): State<AppState>,
    RequireUser(viewer): RequireUser,
    JsonOrForm(body): JsonOrForm<ShowcaseBody>,
) -> AppResult<Json<Board>> {
    let profilo = my_profile(&viewer)?;
    let choice = body.badge.trim();
    let choice = match choice {
        "" => None,
        "nessuno" => Some("nessuno".to_string()),
        key => {
            let (owned,): (bool,) = sqlx::query_as("SELECT EXISTS(SELECT 1 FROM lc_badges WHERE profilo_id = $1 AND badge = $2)")
                .bind(profilo)
                .bind(key)
                .fetch_one(&state.pg)
                .await?;
            if !owned {
                return Err(AppError::field("badge", "Non hai ancora questo badge."));
            }
            Some(key.to_string())
        }
    };
    sqlx::query(
        r#"INSERT INTO lc_badge_state (profilo_id, scelta) VALUES ($1, $2)
           ON CONFLICT (profilo_id) DO UPDATE SET scelta = EXCLUDED.scelta"#,
    )
    .bind(profilo)
    .bind(&choice)
    .execute(&state.pg)
    .await?;
    update_showcase(&state, profilo).await?;
    crate::cache::invalidate_catalog(&state).await;
    Ok(Json(board(&state, profilo).await?))
}

/// `POST /api/badge/visti/`: segna come visti gli avvisi dei nuovi badge.
pub async fn mark_seen(State(state): State<AppState>, RequireUser(viewer): RequireUser) -> AppResult<Json<serde_json::Value>> {
    let profilo = my_profile(&viewer)?;
    sqlx::query("UPDATE lc_badges SET visto = true WHERE profilo_id = $1 AND NOT visto").bind(profilo).execute(&state.pg).await?;
    Ok(Json(json!({ "ok": true })))
}

/// Assegna o toglie uno speciale (usato dall'area admin).
pub async fn set_special(state: &AppState, profilo: i32, badge: &str, on: bool) -> AppResult<()> {
    if !ASSIGNABLE.contains(&badge) {
        return Err(AppError::field("badge", "Badge non assegnabile."));
    }
    if on {
        sqlx::query("INSERT INTO lc_badges (profilo_id, badge) VALUES ($1, $2) ON CONFLICT DO NOTHING")
            .bind(profilo)
            .bind(badge)
            .execute(&state.pg)
            .await?;
    } else {
        sqlx::query("DELETE FROM lc_badges WHERE profilo_id = $1 AND badge = $2").bind(profilo).bind(badge).execute(&state.pg).await?;
    }
    update_showcase(state, profilo).await?;
    crate::cache::invalidate_catalog(state).await;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn livelli() {
        let f = &FAMILIES[0];
        assert_eq!(tier_for(f, 0), 0);
        assert_eq!(tier_for(f, 1), 1);
        assert_eq!(tier_for(f, 49), 2);
        assert_eq!(tier_for(f, 500), 4);
    }

    #[test]
    fn vetrina_automatica() {
        assert_eq!(automatic(&[]), None);
        let owned = vec![("commentatore".to_string(), 1), ("maratoneta".to_string(), 3), ("cinefilo".to_string(), 3)];
        // A parità di livello vince la famiglia che viene prima
        assert_eq!(automatic(&owned).as_deref(), Some("cinefilo:3"));
        let mut with_special = owned.clone();
        with_special.push(("beta".to_string(), 0));
        assert_eq!(automatic(&with_special).as_deref(), Some("beta"));
    }
}
