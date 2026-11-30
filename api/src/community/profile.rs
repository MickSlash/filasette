//! Profilo: pagina pubblica di un utente e modifica del proprio profilo e dell'account.

use axum::{
    extract::{Multipart, Path, State},
    http::HeaderMap,
    Json,
};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::json;

use super::social::{user_card, UserCard, UserCardRow, BORDERS, DEFAULT_THEME, THEMES, USER_CARD_COLUMNS};
use crate::{
    accounts::{self, password, Profile},
    admin::{self, images, Errors, Saved, Upload},
    auth::{self, MaybeViewer, RequireUser},
    cache,
    catalog::kind::Kind,
    error::{AppError, AppResult},
    fmt,
    state::AppState,
    util::JsonOrForm,
};

/// Immagini predefinite dei profili nuovi (come in Django).
pub const DEFAULT_AVATAR: &str = "default/default.png";
pub const DEFAULT_BACKGROUND: &str = "default/Doom.jpeg";
const MAX_BIO: usize = 120;
/// Preferiti mostrati per tipo nella pagina pubblica.
const FAVORITES_PER_KIND: i64 = 60;
const RECENT_COMMENTS: i64 = 20;

// ---------- Pagina pubblica ----------

/// Titolo in forma ridotta per le griglie del profilo.
#[derive(Debug, Serialize)]
pub(super) struct CardOut {
    kind: &'static str,
    id: i32,
    titolo: String,
    absolute_url: String,
    immagine_poster: Option<String>,
    voto: Option<f64>,
    data_uscita: Option<String>,
}

pub(super) type CardRow = (i32, String, Option<String>, Option<String>, Option<f64>, Option<String>);

pub(super) fn card(state: &AppState, kind: Kind, (id, titolo, slug, poster, voto, anno): CardRow) -> CardOut {
    CardOut {
        kind: kind.path(),
        id,
        titolo,
        absolute_url: kind.absolute_url(slug.as_deref().unwrap_or_default()),
        immagine_poster: fmt::media_url(&state.cfg.media_base_url, poster.as_deref()),
        voto,
        data_uscita: anno,
    }
}

pub(super) const CARD_COLUMNS: &str = "m.id, m.titolo, m.slug, m.immagine_poster, m.voto, m.data_uscita";

#[derive(Debug, Serialize)]
struct UserCommentOut {
    id: i32,
    content_type: &'static str,
    titolo: String,
    absolute_url: String,
    commento: String,
    data_commento: String,
}

/// Liste di titoli per tipo, come nel vecchio profilo Django (`{film, serietv, anime}`).
#[derive(Debug, Serialize, Default)]
struct Lists {
    film: Vec<CardOut>,
    serietv: Vec<CardOut>,
    anime: Vec<CardOut>,
}

impl Lists {
    fn set(&mut self, kind: Kind, items: Vec<CardOut>) {
        match kind {
            Kind::Film => self.film = items,
            Kind::SerieTv => self.serietv = items,
            Kind::Anime => self.anime = items,
        }
    }

    fn len(&self) -> usize {
        self.film.len() + self.serietv.len() + self.anime.len()
    }
}

#[derive(Debug, Serialize)]
pub struct PublicProfile {
    user: String,
    is_staff: bool,
    /// Badge Premium (abbonamento attivo o periodo pagato non finito)
    premium: bool,
    data_iscrizione: String,
    immagine_profilo: Option<String>,
    background_image: Option<String>,
    immagine_mini_profilo: Option<String>,
    bordo_profilo: Option<String>,
    colore_tema: String,
    biografia: Option<String>,
    preferiti: Lists,
    visti: Lists,
    da_guardare: Lists,
    /// Titoli con gli stessi generi dei preferiti (servono almeno 3 preferiti)
    consigliati: Vec<CardOut>,
    amici: Vec<UserCard>,
    /// Quanti utenti lo seguono
    seguaci: i64,
    /// Chi guarda lo segue già
    amico: bool,
    is_me: bool,
    commenti: Vec<UserCommentOut>,
    totale_commenti: i64,
    badge: super::badges::Board,
    /// Liste personali: tutte per chi guarda il proprio profilo, solo le pubbliche per gli altri
    liste: Vec<super::lists::ListSummary>,
}

/// Id di `django_content_type` per (app, modello).
pub(crate) async fn content_type_id(state: &AppState, (app, model): (&str, &str)) -> AppResult<Option<i32>> {
    Ok(sqlx::query_as::<_, (i32,)>("SELECT id FROM django_content_type WHERE app_label = $1 AND model = $2")
        .bind(app)
        .bind(model)
        .fetch_optional(&state.pg)
        .await?
        .map(|(id,)| id))
}

/// Titoli guardati per intero: film completati, anime e serie con tutti gli episodi completati.
/// `core_riprendivideo.utente_id` è l'id del profilo.
async fn watched(state: &AppState, profilo: i32, kind: Kind) -> AppResult<Vec<CardOut>> {
    let (media_ct, episode_ct) = kind.content_types();
    let rows: Vec<CardRow> = match (kind.season_tables(), episode_ct) {
        (Some(tables), Some(episode_ct)) => {
            let Some(ct) = content_type_id(state, episode_ct).await? else { return Ok(Vec::new()) };
            sqlx::query_as(&format!(
                r#"SELECT {CARD_COLUMNS} FROM {media} m
                   JOIN {seasons} s ON s.{fk} = m.id
                   JOIN {episodes} e ON e.stagione_id = s.id
                   LEFT JOIN core_riprendivideo r ON r.object_id = e.id AND r.content_type_id = $1
                                                 AND r.utente_id = $2 AND r.completed
                   WHERE NOT m.bozza
                   GROUP BY m.id
                   HAVING count(r.id) > 0 AND count(r.id) = count(e.id)
                   ORDER BY max(r.id) DESC LIMIT 60"#,
                media = kind.table(),
                seasons = tables.seasons,
                fk = tables.season_fk,
                episodes = tables.episodes
            ))
            .bind(ct)
            .bind(profilo)
            .fetch_all(&state.pg)
            .await?
        }
        _ => {
            let Some(ct) = content_type_id(state, media_ct).await? else { return Ok(Vec::new()) };
            sqlx::query_as(&format!(
                r#"SELECT {CARD_COLUMNS} FROM {media} m
                   JOIN core_riprendivideo r ON r.object_id = m.id AND r.content_type_id = $1 AND r.utente_id = $2
                   WHERE r.completed AND NOT m.bozza ORDER BY r.id DESC LIMIT 60"#,
                media = kind.table()
            ))
            .bind(ct)
            .bind(profilo)
            .fetch_all(&state.pg)
            .await?
        }
    };
    Ok(rows.into_iter().map(|r| card(state, kind, r)).collect())
}

/// Consigliati: titoli non ancora tra i preferiti con più generi in comune con i preferiti,
/// poi i più votati. Niente AI: una query, sempre aggiornata.
async fn recommended(state: &AppState, profilo: i32, favorites: &Lists) -> AppResult<Vec<CardOut>> {
    if favorites.len() < 3 {
        return Ok(Vec::new());
    }
    // I 6 generi più frequenti fra i preferiti di tutti i tipi
    let parts: Vec<String> = Kind::ALL
        .iter()
        .map(|k| {
            let (fav, fk) = k.favorites_table();
            let (genre, link, media_col, genre_col) = k.genre_tables();
            format!(
                "SELECT g.genere FROM {fav} f JOIN {link} l ON l.{media_col} = f.{fk} JOIN {genre} g ON g.id = l.{genre_col} WHERE f.profilo_id = $1"
            )
        })
        .collect();
    let genres: Vec<(String,)> = sqlx::query_as(&format!(
        "SELECT genere FROM ({}) t WHERE genere NOT IN ('Anime', 'Animazione') GROUP BY genere ORDER BY count(*) DESC, genere LIMIT 6",
        parts.join(" UNION ALL ")
    ))
    .bind(profilo)
    .fetch_all(&state.pg)
    .await?;
    let genres: Vec<String> = genres.into_iter().map(|(g,)| g).collect();
    if genres.is_empty() {
        return Ok(Vec::new());
    }

    type ScoredRow = (i32, String, Option<String>, Option<String>, Option<f64>, Option<String>, i64);
    let mut scored: Vec<(i64, CardOut)> = Vec::new();
    for kind in Kind::ALL {
        let (genre, link, media_col, genre_col) = kind.genre_tables();
        let (fav, fk) = kind.favorites_table();
        let rows: Vec<ScoredRow> = sqlx::query_as(&format!(
            r#"SELECT {CARD_COLUMNS}, count(*) AS score
               FROM {media} m JOIN {link} l ON l.{media_col} = m.id JOIN {genre} g ON g.id = l.{genre_col}
               WHERE NOT m.bozza AND g.genere = ANY($1)
                 AND NOT EXISTS(SELECT 1 FROM {fav} f WHERE f.{fk} = m.id AND f.profilo_id = $2)
               GROUP BY m.id ORDER BY score DESC, m.voto DESC NULLS LAST LIMIT 12"#,
            media = kind.table()
        ))
        .bind(&genres)
        .bind(profilo)
        .fetch_all(&state.pg)
        .await?;
        scored.extend(rows.into_iter().map(|(id, t, s, p, v, a, score)| (score, card(state, kind, (id, t, s, p, v, a)))));
    }
    scored.sort_by(|a, b| b.0.cmp(&a.0).then(b.1.voto.unwrap_or(0.0).total_cmp(&a.1.voto.unwrap_or(0.0))));
    Ok(scored.into_iter().take(12).map(|(_, c)| c).collect())
}

/// `GET /api/profilo/{username}/`: profilo pubblico come quello del vecchio sito (preferiti, visti,
/// da guardare, consigliati, amici) più gli ultimi commenti.
pub async fn public(
    State(state): State<AppState>,
    MaybeViewer(viewer): MaybeViewer,
    Path(username): Path<String>,
) -> AppResult<Json<PublicProfile>> {
    type Row = (i32, i32, String, bool, DateTime<Utc>, String, String, String, Option<String>, String, Option<String>);
    let row: Option<Row> = sqlx::query_as(
        r#"SELECT p.id, u.id, u.username, u.is_staff, u.date_joined, p.immagine_profilo, p.background_image,
                  p.immagine_mini_profilo, p.bordo_profilo, p.colore_tema, p.biografia
           FROM auth_user u JOIN core_profilo p ON p.user_id = u.id
           WHERE lower(u.username) = lower($1) AND u.is_active"#,
    )
    .bind(username.trim())
    .fetch_optional(&state.pg)
    .await?;
    let (profilo, user_id, user, is_staff, joined, avatar, background, mini, bordo, tema, biografia) = row.ok_or(AppError::NotFound)?;
    let premium = crate::billing::premium_of(&state.pg, user_id).await?;
    let media = state.cfg.media_base_url.as_str();
    let viewer_profilo = viewer.as_ref().and_then(|v| v.profilo_id).unwrap_or(-1);

    let mut preferiti = Lists::default();
    let mut da_guardare = Lists::default();
    let mut visti = Lists::default();
    for kind in Kind::ALL {
        for (lists, (table, fk)) in [(&mut preferiti, kind.favorites_table()), (&mut da_guardare, kind.watch_later_table())] {
            let rows: Vec<CardRow> = sqlx::query_as(&format!(
                "SELECT {CARD_COLUMNS} FROM {table} f JOIN {media_table} m ON m.id = f.{fk}
                 WHERE f.profilo_id = $1 AND NOT m.bozza ORDER BY f.id DESC LIMIT $2",
                media_table = kind.table()
            ))
            .bind(profilo)
            .bind(FAVORITES_PER_KIND)
            .fetch_all(&state.pg)
            .await?;
            lists.set(kind, rows.into_iter().map(|r| card(&state, kind, r)).collect());
        }
        visti.set(kind, watched(&state, profilo, kind).await?);
    }
    let consigliati = recommended(&state, profilo, &preferiti).await?;

    let friends: Vec<UserCardRow> = sqlx::query_as(&format!(
        "SELECT {USER_CARD_COLUMNS}
         FROM core_relazioneamici rel JOIN core_profilo p ON p.id = rel.destinatario_id JOIN auth_user u ON u.id = p.user_id
         WHERE rel.mittente_id = $2 AND u.is_active ORDER BY rel.id DESC LIMIT 60"
    ))
    .bind(viewer_profilo)
    .bind(profilo)
    .fetch_all(&state.pg)
    .await?;
    let amici = friends.into_iter().map(|r| user_card(media, r)).collect();
    let (seguaci, amico): (i64, bool) = sqlx::query_as(
        "SELECT (SELECT count(*) FROM core_relazioneamici WHERE destinatario_id = $1),
                EXISTS(SELECT 1 FROM core_relazioneamici WHERE destinatario_id = $1 AND mittente_id = $2)",
    )
    .bind(profilo)
    .bind(viewer_profilo)
    .fetch_one(&state.pg)
    .await?;

    let parts: Vec<String> = Kind::ALL
        .iter()
        .map(|k| {
            format!(
                "SELECT '{path}' AS kind, c.id, m.titolo, m.slug, c.commento, c.data_commento
                 FROM {comments} c JOIN {media_table} m ON m.id = c.media_id
                 WHERE c.utente_id = $1 AND NOT m.bozza",
                path = k.path(),
                comments = k.comments_table(),
                media_table = k.table()
            )
        })
        .collect();
    let sql = format!("{} ORDER BY data_commento DESC, id DESC LIMIT $2", parts.join(" UNION ALL "));
    let rows: Vec<(String, i32, String, Option<String>, String, DateTime<Utc>)> =
        sqlx::query_as(&sql).bind(profilo).bind(RECENT_COMMENTS).fetch_all(&state.pg).await?;
    let commenti = rows
        .into_iter()
        .filter_map(|(kind, id, titolo, slug, commento, data)| {
            let kind = Kind::from_path(&kind)?;
            Some(UserCommentOut {
                id,
                content_type: kind.path(),
                titolo,
                absolute_url: kind.absolute_url(slug.as_deref().unwrap_or_default()),
                commento,
                data_commento: fmt::datetime(data, state.cfg.timezone),
            })
        })
        .collect();
    let count_sql = Kind::ALL
        .iter()
        .map(|k| format!("(SELECT count(*) FROM {} WHERE utente_id = $1)", k.comments_table()))
        .collect::<Vec<_>>()
        .join(" + ");
    let (totale_commenti,): (i64,) = sqlx::query_as(&format!("SELECT {count_sql}")).bind(profilo).fetch_one(&state.pg).await?;

    Ok(Json(PublicProfile {
        user,
        is_staff,
        premium,
        data_iscrizione: fmt::datetime(joined, state.cfg.timezone),
        immagine_profilo: fmt::media_url(media, Some(&avatar)),
        background_image: fmt::media_url(media, Some(&background)),
        immagine_mini_profilo: fmt::media_url(media, Some(&mini)),
        bordo_profilo: bordo.filter(|b| !b.trim().is_empty()),
        colore_tema: tema,
        biografia: biografia.filter(|b| !b.trim().is_empty()),
        preferiti,
        visti,
        da_guardare,
        consigliati,
        amici,
        seguaci,
        amico,
        is_me: viewer_profilo == profilo,
        commenti,
        totale_commenti,
        badge: super::badges::board(&state, profilo).await?,
        liste: super::lists::summaries(&state, profilo, viewer_profilo != profilo, None).await?,
    }))
}

// ---------- Modifica del profilo ----------

/// `POST /api/my_profile/modifica/` (multipart). Tutti i campi sono facoltativi:
/// - `biografia`;
/// - file `avatar` (quadrato 400×400), `sfondo` (sfondo della pagina), `copertina` (immagine in
///   alto nel profilo pubblico, il "mini profilo" di Django);
/// - `rimuovi_avatar`, `rimuovi_sfondo`, `rimuovi_copertina` per tornare alle immagini predefinite;
/// - `bordo_profilo` (uno dei bordi di `/api/profilo/opzioni/`, vuoto = nessuno);
/// - `colore_tema` (uno dei temi di `/api/profilo/opzioni/`): un tema diverso da quello predefinito
///   si può scegliere solo con il Premium (403 altrimenti; rimandare il tema già salvato va bene).
pub async fn edit(State(state): State<AppState>, RequireUser(viewer): RequireUser, multipart: Multipart) -> AppResult<Json<Profile>> {
    let profilo = viewer.profilo_id.ok_or(AppError::NotFound)?;
    let mut upload = Upload::read(multipart).await?;
    let mut errors = Errors::default();
    let has_bio = upload.has_field("biografia");
    let biografia = errors.optional(&upload, "biografia", MAX_BIO);
    let has_border = upload.has_field("bordo_profilo");
    let border = upload.text("bordo_profilo");
    if border.as_deref().is_some_and(|b| !BORDERS.contains(&b)) {
        errors.add("bordo_profilo", "Bordo non disponibile.");
    }
    let theme = upload.text("colore_tema");
    if theme.as_deref().is_some_and(|t| !THEMES.contains(&t)) {
        errors.add("colore_tema", "Tema non disponibile.");
    }
    errors.into_result()?;
    if let Some(theme) = theme.as_deref().filter(|t| *t != DEFAULT_THEME) {
        let (current,): (String,) =
            sqlx::query_as("SELECT colore_tema FROM core_profilo WHERE id = $1").bind(profilo).fetch_one(&state.pg).await?;
        if theme != current && !crate::billing::premium_of(&state.pg, viewer.user_id).await? {
            return Err(AppError::Denied(crate::billing::PREMIUM_ONLY.into()));
        }
    }
    cache::rate_limit(&state, &format!("profile-edit:{}", viewer.user_id), 30, 600).await?;

    let (old_avatar, old_background, old_cover): (String, String, String) =
        sqlx::query_as("SELECT immagine_profilo, background_image, immagine_mini_profilo FROM core_profilo WHERE id = $1")
            .bind(profilo)
            .fetch_one(&state.pg)
            .await?;

    let mut saved = Saved::default();
    let result = async {
        let avatar = match upload.take_file("avatar") {
            Some(bytes) => Some(admin::save_image(&state, &mut saved, bytes, images::AVATAR, &viewer.username, "avatar").await?),
            None => upload.flag("rimuovi_avatar").then(|| DEFAULT_AVATAR.to_string()),
        };
        let background = match upload.take_file("sfondo") {
            Some(bytes) => Some(admin::save_image(&state, &mut saved, bytes, images::PROFILE_BACKGROUND, &viewer.username, "sfondo").await?),
            None => upload.flag("rimuovi_sfondo").then(|| DEFAULT_BACKGROUND.to_string()),
        };
        let cover = match upload.take_file("copertina") {
            Some(bytes) => Some(admin::save_image(&state, &mut saved, bytes, images::PROFILE_BACKGROUND, &viewer.username, "copertina").await?),
            None => upload.flag("rimuovi_copertina").then(|| DEFAULT_BACKGROUND.to_string()),
        };
        sqlx::query(
            r#"UPDATE core_profilo SET
                   immagine_profilo = COALESCE($2, immagine_profilo),
                   background_image = COALESCE($3, background_image),
                   immagine_mini_profilo = COALESCE($4, immagine_mini_profilo),
                   biografia = CASE WHEN $5 THEN $6 ELSE biografia END,
                   bordo_profilo = CASE WHEN $7 THEN $8 ELSE bordo_profilo END,
                   colore_tema = COALESCE($9, colore_tema)
               WHERE id = $1"#,
        )
        .bind(profilo)
        .bind(&avatar)
        .bind(&background)
        .bind(&cover)
        .bind(has_bio)
        .bind(&biografia)
        .bind(has_border)
        .bind(&border)
        .bind(&theme)
        .execute(&state.pg)
        .await?;
        Ok::<_, AppError>((avatar, background, cover))
    }
    .await;
    let (avatar, background, cover) = match result {
        Ok(v) => v,
        Err(err) => {
            saved.rollback(&state).await;
            return Err(err);
        }
    };
    // Le immagini sostituite non servono più (solo quelle caricate da questo backend)
    let mut replaced = Vec::new();
    for (new, old) in [(avatar, old_avatar), (background, old_background), (cover, old_cover)] {
        if new.is_some_and(|n| n != old) {
            replaced.push(old);
        }
    }
    admin::delete_managed(&state, replaced).await;
    // Avatar, bordo e sfondo compaiono nei commenti delle schede
    cache::invalidate_catalog(&state).await;
    Ok(Json(accounts::load_profile(&state, viewer.user_id).await?))
}

// ---------- Account: password, email, username ----------

async fn check_password(state: &AppState, user_id: i32, candidate: &str) -> AppResult<()> {
    cache::rate_limit(state, &format!("password-check:{user_id}"), 10, 900).await?;
    let (encoded,): (String,) = sqlx::query_as("SELECT password FROM auth_user WHERE id = $1").bind(user_id).fetch_one(&state.pg).await?;
    let candidate = candidate.to_string();
    let valid = tokio::task::spawn_blocking(move || password::verify(&candidate, &encoded))
        .await
        .map_err(|e| AppError::Internal(e.into()))?;
    if valid {
        Ok(())
    } else {
        Err(AppError::field("password_attuale", "La password attuale non è corretta."))
    }
}

#[derive(Debug, Deserialize)]
pub struct PasswordBody {
    password_attuale: String,
    nuova_password: String,
}

/// `POST /api/my_profile/password/` con `password_attuale` e `nuova_password`.
pub async fn change_password(
    State(state): State<AppState>,
    RequireUser(viewer): RequireUser,
    JsonOrForm(body): JsonOrForm<PasswordBody>,
) -> AppResult<Json<serde_json::Value>> {
    let problems = accounts::password_problems(&body.nuova_password, &viewer.username);
    if !problems.is_empty() {
        return Err(AppError::Fields(json!({ "nuova_password": problems })));
    }
    check_password(&state, viewer.user_id, &body.password_attuale).await?;
    let plain = body.nuova_password.clone();
    let hash = tokio::task::spawn_blocking(move || password::make(&plain))
        .await
        .map_err(|e| AppError::Internal(e.into()))?;
    sqlx::query("UPDATE auth_user SET password = $1 WHERE id = $2").bind(&hash).bind(viewer.user_id).execute(&state.pg).await?;
    tracing::info!(user = %viewer.username, "password cambiata");
    Ok(Json(json!({ "detail": "Password aggiornata." })))
}

#[derive(Debug, Deserialize)]
pub struct EmailBody {
    email: String,
    password_attuale: String,
}

/// `POST /api/my_profile/email/` con `email` e `password_attuale`.
pub async fn change_email(
    State(state): State<AppState>,
    RequireUser(viewer): RequireUser,
    JsonOrForm(body): JsonOrForm<EmailBody>,
) -> AppResult<Json<Profile>> {
    let email = body.email.trim().to_lowercase();
    if !accounts::email_is_valid(&email) {
        return Err(AppError::field("email", "Inserisci un indirizzo email valido."));
    }
    check_password(&state, viewer.user_id, &body.password_attuale).await?;
    let (taken,): (bool,) = sqlx::query_as("SELECT EXISTS(SELECT 1 FROM auth_user WHERE lower(email) = $1 AND id <> $2)")
        .bind(&email)
        .bind(viewer.user_id)
        .fetch_one(&state.pg)
        .await?;
    if taken {
        return Err(AppError::field("email", "Esiste già un account con questa email."));
    }
    sqlx::query("UPDATE auth_user SET email = $1 WHERE id = $2").bind(&email).bind(viewer.user_id).execute(&state.pg).await?;
    Ok(Json(accounts::load_profile(&state, viewer.user_id).await?))
}

#[derive(Debug, Deserialize)]
pub struct UsernameBody {
    username: String,
}

/// `POST /api/my_profile/username/` con il nuovo `username`.
pub async fn change_username(
    State(state): State<AppState>,
    RequireUser(viewer): RequireUser,
    headers: HeaderMap,
    JsonOrForm(body): JsonOrForm<UsernameBody>,
) -> AppResult<Json<Profile>> {
    let username = body.username.trim().to_string();
    let problems = accounts::username_problems(&username);
    if !problems.is_empty() {
        return Err(AppError::Fields(json!({ "username": problems })));
    }
    if username != viewer.username {
        cache::rate_limit(&state, &format!("username:{}", viewer.user_id), 5, 86_400).await?;
        let (taken,): (bool,) = sqlx::query_as("SELECT EXISTS(SELECT 1 FROM auth_user WHERE lower(username) = lower($1) AND id <> $2)")
            .bind(&username)
            .bind(viewer.user_id)
            .fetch_one(&state.pg)
            .await?;
        if taken {
            return Err(AppError::field("username", "Questo username è già in uso."));
        }
        sqlx::query("UPDATE auth_user SET username = $1 WHERE id = $2")
            .bind(&username)
            .bind(viewer.user_id)
            .execute(&state.pg)
            .await
            .map_err(|e| match &e {
                sqlx::Error::Database(db) if db.is_unique_violation() => AppError::field("username", "Questo username è già in uso."),
                _ => e.into(),
            })?;
        // Il nome è nella cache dell'autenticazione e nei commenti delle schede
        if let Some(token) = auth::token_from_headers(&headers) {
            auth::forget_token(&state, token).await;
        }
        cache::invalidate_catalog(&state).await;
        tracing::info!(old = %viewer.username, new = %username, "username cambiato");
    }
    Ok(Json(accounts::load_profile(&state, viewer.user_id).await?))
}
