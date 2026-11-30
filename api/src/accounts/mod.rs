//! Account: registrazione, login a token (compatibile DRF), logout, profilo, preferiti.

pub mod password;

use axum::{
    extract::State,
    http::{HeaderMap, StatusCode},
    response::IntoResponse,
    routing::{get, post},
    Json, Router,
};
use redis::AsyncCommands;
use serde::{Deserialize, Serialize};
use serde_json::json;

use crate::{
    auth::{self, RequireUser},
    catalog::{kind::Kind, model::MediaOut, repo},
    error::{AppError, AppResult},
    fmt,
    state::AppState,
    util::{self, JsonOrForm},
};

/// Tentativi di login sbagliati consentiti per username prima del blocco temporaneo.
const MAX_LOGIN_FAILURES: u64 = 10;
const LOGIN_LOCK_SECS: i64 = 15 * 60;

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/api-token-auth/", post(login))
        .route("/auth/register/", post(register))
        .route("/auth/logout/", post(logout))
        .route("/my_profile/", get(my_profile))
        .route("/my_profile/favorites/", get(favorites))
        .route("/my_profile/add_to_favorites/", post(add_favorite))
        .route("/my_profile/remove_from_favorites/", post(remove_favorite))
}

// ---------- Profilo ----------

#[derive(Debug, Serialize)]
pub struct CommentImage {
    id: i32,
    immagine_animata: Option<String>,
}

/// Profilo dell'utente loggato (stessi nomi di campo del profilo Django usato dal frontend).
#[derive(Debug, Serialize)]
pub struct Profile {
    id: i32,
    user: String,
    email: String,
    is_staff: bool,
    /// Abbonamento Premium attivo o periodo pagato non ancora finito (vedi `billing`)
    premium: bool,
    amici: Vec<serde_json::Value>,
    is_online: bool,
    immagine_profilo: Option<String>,
    background_image: Option<String>,
    immagine_mini_profilo: Option<String>,
    biografia: Option<String>,
    colore_tema: String,
    bordo_profilo: Option<String>,
    commento_immagine: Option<CommentImage>,
    /// Badge ottenuti e non ancora visti (solo in `GET /api/my_profile/`).
    #[serde(skip_serializing_if = "Vec::is_empty")]
    badge_nuovi: Vec<crate::community::badges::NewBadge>,
}

type ProfileRow = (
    String,
    String,
    bool,
    i32,
    String,
    String,
    String,
    bool,
    Option<String>,
    String,
    Option<String>,
    Option<i32>,
    Option<String>,
);

pub async fn load_profile(state: &AppState, user_id: i32) -> AppResult<Profile> {
    let row: Option<ProfileRow> = sqlx::query_as(
        r#"SELECT u.username, u.email, u.is_staff, p.id, p.immagine_profilo, p.background_image,
                  p.immagine_mini_profilo, p.is_online, p.biografia, p.colore_tema, p.bordo_profilo,
                  cp.id, cp.immagine_animata
           FROM auth_user u
           JOIN core_profilo p ON p.user_id = u.id
           LEFT JOIN core_commentoprofilo cp ON cp.id = p.commento_immagine_id
           WHERE u.id = $1"#,
    )
    .bind(user_id)
    .fetch_optional(&state.pg)
    .await?;
    let (user, email, is_staff, id, img, bg, mini, is_online, biografia, colore_tema, bordo, cp_id, animata) =
        row.ok_or(AppError::NotFound)?;
    let premium = crate::billing::premium_of(&state.pg, user_id).await?;
    let media = state.cfg.media_base_url.as_str();
    Ok(Profile {
        id,
        user,
        email,
        is_staff,
        premium,
        amici: Vec::new(),
        is_online,
        immagine_profilo: fmt::media_url(media, Some(&img)),
        background_image: fmt::media_url(media, Some(&bg)),
        immagine_mini_profilo: fmt::media_url(media, Some(&mini)),
        biografia,
        colore_tema,
        bordo_profilo: bordo.filter(|b| !b.is_empty()),
        commento_immagine: cp_id.map(|id| CommentImage { id, immagine_animata: fmt::media_url(media, animata.as_deref()) }),
        badge_nuovi: Vec::new(),
    })
}

/// `GET /api/my_profile/`
async fn my_profile(State(state): State<AppState>, RequireUser(viewer): RequireUser) -> AppResult<Json<Profile>> {
    let mut profile = load_profile(&state, viewer.user_id).await?;
    match crate::community::badges::unseen(&state, profile.id).await {
        Ok(new) => profile.badge_nuovi = new,
        Err(err) => tracing::warn!(%err, "badge nuovi non letti"),
    }
    Ok(Json(profile))
}

// ---------- Token ----------

pub async fn token_for(state: &AppState, user_id: i32) -> AppResult<String> {
    if let Some((key,)) = sqlx::query_as::<_, (String,)>("SELECT key FROM authtoken_token WHERE user_id = $1")
        .bind(user_id)
        .fetch_optional(&state.pg)
        .await?
    {
        return Ok(key);
    }
    let key = util::new_token_key();
    sqlx::query("INSERT INTO authtoken_token (key, created, user_id) VALUES ($1, now(), $2)")
        .bind(&key)
        .bind(user_id)
        .execute(&state.pg)
        .await?;
    Ok(key)
}

// ---------- Login ----------

#[derive(Debug, Deserialize)]
struct LoginBody {
    username: String,
    password: String,
}

fn invalid_credentials() -> AppError {
    AppError::Fields(json!({ "non_field_errors": ["Impossibile eseguire il login con le credenziali immesse."] }))
}

/// `POST /api/api-token-auth/` con `username` e `password` → `{"token": "..."}` (come DRF).
async fn login(State(state): State<AppState>, JsonOrForm(body): JsonOrForm<LoginBody>) -> AppResult<Json<serde_json::Value>> {
    let username = body.username.trim().to_string();
    if username.is_empty() || body.password.is_empty() {
        return Err(invalid_credentials());
    }
    let mut redis = state.redis.clone();
    let lock_key = format!("lc:login:fail:{}", username.to_lowercase());
    let failures: u64 = redis.get::<_, Option<u64>>(&lock_key).await.ok().flatten().unwrap_or(0);
    if failures >= MAX_LOGIN_FAILURES {
        return Err(AppError::TooManyRequests);
    }

    let user: Option<(i32, String, bool)> = sqlx::query_as("SELECT id, password, is_active FROM auth_user WHERE username = $1")
        .bind(&username)
        .fetch_optional(&state.pg)
        .await?;
    let encoded = user.as_ref().map(|u| u.1.clone()).unwrap_or_else(|| password::DUMMY_HASH.to_string());
    let candidate = body.password.clone();
    let valid = tokio::task::spawn_blocking(move || password::verify(&candidate, &encoded))
        .await
        .map_err(|e| AppError::Internal(e.into()))?;

    match user {
        Some((user_id, _, true)) if valid => {
            let _: Result<(), _> = redis.del(&lock_key).await;
            sqlx::query("UPDATE auth_user SET last_login = now() WHERE id = $1").bind(user_id).execute(&state.pg).await?;
            Ok(Json(json!({ "token": token_for(&state, user_id).await? })))
        }
        _ => {
            let _: Result<u64, _> = redis.incr(&lock_key, 1).await;
            let _: Result<bool, _> = redis.expire(&lock_key, LOGIN_LOCK_SECS).await;
            Err(invalid_credentials())
        }
    }
}

// ---------- Registrazione ----------

#[derive(Debug, Deserialize)]
struct RegisterBody {
    username: String,
    email: String,
    password: String,
}

/// Problemi di uno username (vuoto = valido).
pub fn username_problems(username: &str) -> Vec<&'static str> {
    let mut problems = Vec::new();
    if !(3..=150).contains(&username.chars().count()) {
        problems.push("Lo username deve avere da 3 a 150 caratteri.");
    }
    if !username.chars().all(|c| c.is_alphanumeric() || "@.+-_".contains(c)) {
        problems.push("Usa solo lettere, numeri e i caratteri @ . + - _");
    }
    problems
}

pub fn email_is_valid(email: &str) -> bool {
    email.len() <= 254
        && email.split_once('@').is_some_and(|(local, domain)| !local.is_empty() && domain.contains('.') && !domain.starts_with('.') && !domain.ends_with('.'))
        && !email.contains(char::is_whitespace)
}

/// Problemi di una password nuova (vuoto = valida), come i validatori predefiniti di Django.
pub fn password_problems(password: &str, username: &str) -> Vec<&'static str> {
    let mut problems = Vec::new();
    if password.chars().count() < 8 {
        problems.push("La password deve avere almeno 8 caratteri.");
    }
    if !password.is_empty() && password.chars().all(|c| c.is_ascii_digit()) {
        problems.push("La password non può essere composta solo da numeri.");
    }
    if username.len() >= 3 && password.to_lowercase().contains(&username.to_lowercase()) {
        problems.push("La password è troppo simile allo username.");
    }
    problems
}

fn validate_registration(body: &RegisterBody) -> Result<(), AppError> {
    let mut errors = serde_json::Map::new();
    let mut add = |field: &str, msg: &str| {
        errors.entry(field.to_string()).or_insert_with(|| json!([])).as_array_mut().unwrap().push(json!(msg));
    };
    let username = body.username.trim();
    for problem in username_problems(username) {
        add("username", problem);
    }
    if !email_is_valid(body.email.trim()) {
        add("email", "Inserisci un indirizzo email valido.");
    }
    for problem in password_problems(&body.password, username) {
        add("password", problem);
    }
    if errors.is_empty() {
        Ok(())
    } else {
        Err(AppError::Fields(serde_json::Value::Object(errors)))
    }
}

/// Crea utente + profilo con i valori predefiniti di Django. Restituisce l'id utente.
pub async fn create_user(state: &AppState, username: &str, email: &str, password_hash: &str, is_staff: bool) -> AppResult<i32> {
    let mut tx = state.pg.begin().await?;
    let (user_id,): (i32,) = sqlx::query_as(
        r#"INSERT INTO auth_user (password, last_login, is_superuser, username, first_name, last_name, email, is_staff, is_active, date_joined)
           VALUES ($1, NULL, $2, $3, '', '', $4, $2, true, now()) RETURNING id"#,
    )
    .bind(password_hash)
    .bind(is_staff)
    .bind(username)
    .bind(email)
    .fetch_one(&mut *tx)
    .await
    .map_err(|e| match &e {
        sqlx::Error::Database(db) if db.is_unique_violation() => AppError::field("username", "Questo username è già in uso."),
        _ => e.into(),
    })?;
    sqlx::query(
        r#"INSERT INTO core_profilo (immagine_profilo, is_online, user_id, background_image, colore_tema, premium,
                                     immagine_mini_profilo, is_banned)
           VALUES ('default/default.png', false, $1, 'default/Doom.jpeg', 'DeathStar', false, 'default/Doom.jpeg', false)"#,
    )
    .bind(user_id)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(user_id)
}

/// `POST /api/auth/register/` con `username`, `email`, `password` → 201 `{"token", "user"}`.
async fn register(State(state): State<AppState>, JsonOrForm(body): JsonOrForm<RegisterBody>) -> AppResult<impl IntoResponse> {
    validate_registration(&body)?;
    let username = body.username.trim().to_string();
    let email = body.email.trim().to_lowercase();

    let (username_taken, email_taken): (bool, bool) = sqlx::query_as(
        "SELECT EXISTS(SELECT 1 FROM auth_user WHERE lower(username) = lower($1)), EXISTS(SELECT 1 FROM auth_user WHERE lower(email) = $2)",
    )
    .bind(&username)
    .bind(&email)
    .fetch_one(&state.pg)
    .await?;
    if username_taken {
        return Err(AppError::field("username", "Questo username è già in uso."));
    }
    if email_taken {
        return Err(AppError::field("email", "Esiste già un account con questa email."));
    }

    let plain = body.password.clone();
    let hash = tokio::task::spawn_blocking(move || password::make(&plain))
        .await
        .map_err(|e| AppError::Internal(e.into()))?;
    let user_id = create_user(&state, &username, &email, &hash, false).await?;
    let token = token_for(&state, user_id).await?;
    let profile = load_profile(&state, user_id).await?;
    Ok((StatusCode::CREATED, Json(json!({ "token": token, "user": profile }))))
}

/// `POST /api/auth/logout/`: invalida il token usato.
async fn logout(State(state): State<AppState>, RequireUser(_viewer): RequireUser, headers: HeaderMap) -> AppResult<StatusCode> {
    if let Some(key) = headers
        .get(axum::http::header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.split_once(' '))
        .map(|(_, k)| k.trim().to_string())
    {
        sqlx::query("DELETE FROM authtoken_token WHERE key = $1").bind(&key).execute(&state.pg).await?;
        auth::forget_token(&state, &key).await;
    }
    Ok(StatusCode::NO_CONTENT)
}

// ---------- Preferiti ----------

#[derive(Debug, Serialize)]
struct FavoritesOut {
    film: Vec<MediaOut>,
    serietv: Vec<MediaOut>,
    anime: Vec<MediaOut>,
}

/// `GET /api/my_profile/favorites/` → `{"film": [...], "serietv": [...], "anime": [...]}`
async fn favorites(State(state): State<AppState>, RequireUser(viewer): RequireUser) -> AppResult<Json<FavoritesOut>> {
    let profilo = viewer.profilo_id.ok_or(AppError::NotFound)?;
    let mut lists = Vec::new();
    for kind in [Kind::Film, Kind::SerieTv, Kind::Anime] {
        let (table, fk) = kind.favorites_table();
        let ids: Vec<(i32,)> = sqlx::query_as(&format!("SELECT {fk} FROM {table} WHERE profilo_id = $1 ORDER BY id DESC"))
            .bind(profilo)
            .fetch_all(&state.pg)
            .await?;
        let ids: Vec<i32> = ids.into_iter().map(|(id,)| id).collect();
        let mut rows = repo::fetch_by_ids(&state.pg, kind, &ids, false).await?;
        rows.sort_by_key(|r| ids.iter().position(|id| *id == r.id));
        lists.push(repo::assemble(&state, kind, rows, Some(profilo)).await?);
    }
    let anime = lists.pop().unwrap_or_default();
    let serietv = lists.pop().unwrap_or_default();
    let film = lists.pop().unwrap_or_default();
    Ok(Json(FavoritesOut { film, serietv, anime }))
}

#[derive(Debug, Deserialize)]
struct FavoriteBody {
    media_type: String,
    media_id: i32,
}

async fn change_favorite(state: &AppState, viewer: &auth::Viewer, body: &FavoriteBody, add: bool) -> AppResult<()> {
    let kind = Kind::from_path(&body.media_type).ok_or_else(|| AppError::field("media_type", "Tipo non valido: usa film, serietv o anime."))?;
    let profilo = viewer.profilo_id.ok_or(AppError::NotFound)?;
    let (table, fk) = kind.favorites_table();
    let sql = if add {
        format!(
            "INSERT INTO {table} ({fk}, profilo_id) SELECT id, $2 FROM {media} WHERE id = $1 AND NOT bozza ON CONFLICT DO NOTHING",
            media = kind.table()
        )
    } else {
        format!("DELETE FROM {table} WHERE {fk} = $1 AND profilo_id = $2")
    };
    sqlx::query(&sql).bind(body.media_id).bind(profilo).execute(&state.pg).await?;
    // Avvisi dei nuovi episodi: un titolo (ri)aggiunto riparte dall'episodio più recente
    sqlx::query("DELETE FROM lc_episode_marks WHERE profilo_id = $1 AND kind = $2 AND media_id = $3")
        .bind(profilo)
        .bind(kind.path())
        .bind(body.media_id)
        .execute(&state.pg)
        .await?;
    Ok(())
}

/// `POST /api/my_profile/add_to_favorites/` con `media_type` e `media_id`
async fn add_favorite(
    State(state): State<AppState>,
    RequireUser(viewer): RequireUser,
    JsonOrForm(body): JsonOrForm<FavoriteBody>,
) -> AppResult<Json<serde_json::Value>> {
    change_favorite(&state, &viewer, &body, true).await?;
    Ok(Json(json!({ "is_favorite": true })))
}

/// `POST /api/my_profile/remove_from_favorites/` con `media_type` e `media_id`
async fn remove_favorite(
    State(state): State<AppState>,
    RequireUser(viewer): RequireUser,
    JsonOrForm(body): JsonOrForm<FavoriteBody>,
) -> AppResult<Json<serde_json::Value>> {
    change_favorite(&state, &viewer, &body, false).await?;
    Ok(Json(json!({ "is_favorite": false })))
}
