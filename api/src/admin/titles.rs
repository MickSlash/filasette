//! Titoli: elenco con ricerca, dettaglio per la modifica, creazione, modifica, eliminazione.

use std::collections::HashMap;

use axum::{
    extract::{Multipart, Path, Query, State},
    http::StatusCode,
    response::IntoResponse,
    Json,
};
use serde::{Deserialize, Serialize};
use sqlx::{Postgres, Transaction};

use super::{delete_managed, images, kind_from, save_image, title_row, Errors, Saved, TitleRow, TitleRowDb, Upload};
use crate::{
    auth::RequireStaff,
    cache,
    catalog::{kind::Kind, model::MediaRow, repo},
    error::{AppError, AppResult},
    fmt,
    state::AppState,
    streaming, util,
};

const MAX_SCREENSHOTS: usize = 12;
const LIST_PAGE_SIZE: i64 = 30;

// ---------- Elenco ----------

#[derive(Debug, Deserialize)]
pub struct ListQuery {
    q: Option<String>,
    page: Option<i64>,
}

#[derive(Debug, Serialize)]
pub struct ListOut {
    count: i64,
    page: i64,
    pages: i64,
    results: Vec<TitleRow>,
}

/// `GET /api/admin/{kind}/?q=&page=`: tutti i titoli (bozze comprese), ricerca per titolo.
pub async fn list(
    State(state): State<AppState>,
    RequireStaff(_): RequireStaff,
    Path(segment): Path<String>,
    Query(query): Query<ListQuery>,
) -> AppResult<Json<ListOut>> {
    let kind = kind_from(&segment)?;
    let q = query.q.map(|q| q.trim().to_string()).filter(|q| !q.is_empty());
    let page = query.page.unwrap_or(1).max(1);
    let filter = "($1::text IS NULL OR strpos(lower(titolo), lower($1)) > 0)";

    let (count,): (i64,) = sqlx::query_as(&format!("SELECT count(*) FROM {} WHERE {filter}", kind.table()))
        .bind(&q)
        .fetch_one(&state.pg)
        .await?;
    let sql = format!(
        "SELECT '{}', id, titolo, slug, bozza, immagine_poster, creato_in_data, aggiornato_in_data FROM {} \
         WHERE {filter} ORDER BY aggiornato_in_data DESC, id DESC LIMIT $2 OFFSET $3",
        kind.path(),
        kind.table()
    );
    let rows: Vec<TitleRowDb> = sqlx::query_as(&sql)
        .bind(&q)
        .bind(LIST_PAGE_SIZE)
        .bind((page - 1) * LIST_PAGE_SIZE)
        .fetch_all(&state.pg)
        .await?;
    Ok(Json(ListOut {
        count,
        page,
        pages: ((count + LIST_PAGE_SIZE - 1) / LIST_PAGE_SIZE).max(1),
        results: rows.into_iter().filter_map(|r| title_row(&state, r)).collect(),
    }))
}

// ---------- Dettaglio per la modifica ----------

#[derive(Debug, Serialize)]
pub struct ImageEdit {
    id: i32,
    url: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct EpisodeEdit {
    pub id: i32,
    pub numero_episodio: i32,
    pub nome_episodio: String,
    /// Link .m3u8 originale (dalla tabella dei link)
    pub streaming_url: Option<String>,
    pub thumbnail: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct SpecialEdit {
    id: i32,
    titolo: String,
    streaming_url: Option<String>,
    thumbnail: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct SeasonEdit {
    id: i32,
    numero_stagione: i32,
    episodi: Vec<EpisodeEdit>,
    speciali: Vec<SpecialEdit>,
}

/// Tutti i dati di un titolo nella forma comoda per il form di modifica.
#[derive(Debug, Serialize)]
pub struct EditTitle {
    kind: &'static str,
    id: i32,
    titolo: String,
    descrizione: String,
    voto: Option<f64>,
    data_uscita: Option<String>,
    durata: Option<String>,
    lingua: String,
    eta_consigliata: Option<String>,
    qualita_video: Option<String>,
    trailer: Option<String>,
    bozza: bool,
    slug: Option<String>,
    absolute_url: String,
    generi: Vec<i32>,
    streaming_url: Option<String>,
    immagine_poster: Option<String>,
    immagine_background: Option<String>,
    logo: Option<String>,
    screenshots: Vec<ImageEdit>,
    stagioni: Vec<SeasonEdit>,
}

async fn load_row(state: &AppState, kind: Kind, id: i32) -> AppResult<MediaRow> {
    repo::fetch_by_ids(&state.pg, kind, &[id], true).await?.pop().ok_or(AppError::NotFound)
}

async fn screenshot_rows(state: &AppState, kind: Kind, id: i32) -> AppResult<Vec<(i32, Option<String>)>> {
    let (table, fk) = kind.images_table();
    Ok(sqlx::query_as(&format!("SELECT id, immagini FROM {table} WHERE {fk} = $1 ORDER BY id"))
        .bind(id)
        .fetch_all(&state.pg)
        .await?)
}

type EpisodeDb = (i32, i32, i32, String, String, Option<String>);
type SpecialDb = (i32, i32, String, String, Option<String>);

/// Stagioni, episodi e speciali di un titolo (righe grezze dal database).
async fn season_rows(state: &AppState, kind: Kind, id: i32) -> AppResult<(Vec<(i32, i32)>, Vec<EpisodeDb>, Vec<SpecialDb>)> {
    let Some(tables) = kind.season_tables() else {
        return Ok((Vec::new(), Vec::new(), Vec::new()));
    };
    let seasons: Vec<(i32, i32)> = sqlx::query_as(&format!(
        "SELECT id, numero_stagione FROM {} WHERE {} = $1 ORDER BY numero_stagione, id",
        tables.seasons, tables.season_fk
    ))
    .bind(id)
    .fetch_all(&state.pg)
    .await?;
    let season_ids: Vec<i32> = seasons.iter().map(|s| s.0).collect();
    let episodes: Vec<EpisodeDb> = sqlx::query_as(&format!(
        "SELECT id, stagione_id, numero_episodio, nome_episodio, streaming_link, thumbnail FROM {} \
         WHERE stagione_id = ANY($1) ORDER BY numero_episodio, id",
        tables.episodes
    ))
    .bind(&season_ids)
    .fetch_all(&state.pg)
    .await?;
    let specials: Vec<SpecialDb> = if kind == Kind::Anime {
        sqlx::query_as(
            r#"SELECT id, stagione_id, titolo, streaming_link, thumbnail FROM "Anime_specialivideo"
               WHERE stagione_id = ANY($1) ORDER BY id"#,
        )
        .bind(&season_ids)
        .fetch_all(&state.pg)
        .await?
    } else {
        Vec::new()
    };
    Ok((seasons, episodes, specials))
}

pub async fn edit_payload(state: &AppState, kind: Kind, id: i32) -> AppResult<EditTitle> {
    let row = load_row(state, kind, id).await?;
    let media = state.cfg.media_base_url.as_str();
    let (_, links, media_col, genre_col) = kind.genre_tables();
    let generi: Vec<(i32,)> = sqlx::query_as(&format!("SELECT {genre_col} FROM {links} WHERE {media_col} = $1 ORDER BY {genre_col}"))
        .bind(id)
        .fetch_all(&state.pg)
        .await?;
    let screenshots = screenshot_rows(state, kind, id).await?;
    let (seasons, episodes, specials) = season_rows(state, kind, id).await?;

    let mut players: Vec<&str> = row.streaming_link.as_deref().into_iter().collect();
    players.extend(episodes.iter().map(|e| e.4.as_str()));
    players.extend(specials.iter().map(|s| s.3.as_str()));
    let links_by_player = streaming::raw_links_for(state, &players).await?;

    let mut episodes_by: HashMap<i32, Vec<EpisodeEdit>> = HashMap::new();
    for (ep_id, season_id, numero, nome, player, thumb) in &episodes {
        episodes_by.entry(*season_id).or_default().push(EpisodeEdit {
            id: *ep_id,
            numero_episodio: *numero,
            nome_episodio: nome.clone(),
            streaming_url: links_by_player.get(player).cloned(),
            thumbnail: fmt::media_url(media, thumb.as_deref()),
        });
    }
    let mut specials_by: HashMap<i32, Vec<SpecialEdit>> = HashMap::new();
    for (sp_id, season_id, titolo, player, thumb) in &specials {
        specials_by.entry(*season_id).or_default().push(SpecialEdit {
            id: *sp_id,
            titolo: titolo.clone(),
            streaming_url: links_by_player.get(player).cloned(),
            thumbnail: fmt::media_url(media, thumb.as_deref()),
        });
    }

    Ok(EditTitle {
        kind: kind.path(),
        id,
        absolute_url: kind.absolute_url(row.slug.as_deref().unwrap_or_default()),
        streaming_url: row.streaming_link.as_ref().and_then(|p| links_by_player.get(p).cloned()),
        titolo: row.titolo,
        descrizione: row.descrizione,
        voto: row.voto,
        data_uscita: row.data_uscita,
        durata: row.durata,
        lingua: row.lingua,
        eta_consigliata: row.eta_consigliata,
        qualita_video: row.qualita_video,
        trailer: row.trailer,
        bozza: row.bozza,
        slug: row.slug,
        generi: generi.into_iter().map(|(g,)| g).collect(),
        immagine_poster: fmt::media_url(media, row.immagine_poster.as_deref()),
        immagine_background: fmt::media_url(media, row.immagine_background.as_deref()),
        logo: fmt::media_url(media, row.logo.as_deref()),
        screenshots: screenshots.into_iter().map(|(id, path)| ImageEdit { id, url: fmt::media_url(media, path.as_deref()) }).collect(),
        stagioni: seasons
            .into_iter()
            .map(|(season_id, numero)| SeasonEdit {
                id: season_id,
                numero_stagione: numero,
                episodi: episodes_by.remove(&season_id).unwrap_or_default(),
                speciali: specials_by.remove(&season_id).unwrap_or_default(),
            })
            .collect(),
    })
}

/// `GET /api/admin/{kind}/{id}/`
pub async fn detail(State(state): State<AppState>, RequireStaff(_): RequireStaff, Path((segment, id)): Path<(String, i32)>) -> AppResult<Json<EditTitle>> {
    let kind = kind_from(&segment)?;
    Ok(Json(edit_payload(&state, kind, id).await?))
}

// ---------- Validazione ----------

struct TitleInput {
    titolo: String,
    descrizione: String,
    voto: Option<f64>,
    data_uscita: Option<String>,
    durata: Option<String>,
    lingua: String,
    eta_consigliata: Option<String>,
    qualita_video: Option<String>,
    trailer: Option<String>,
    bozza: bool,
    generi: Vec<i32>,
    /// Solo film: link .m3u8 (None = nessun link)
    streaming_url: Option<String>,
}

fn validate(kind: Kind, upload: &Upload, creating: bool) -> AppResult<TitleInput> {
    let mut errors = Errors::default();
    let max_title = if kind == Kind::Film { 200 } else { 120 };
    let titolo = errors.optional(upload, "titolo", max_title).unwrap_or_default();
    if titolo.is_empty() {
        errors.add("titolo", "Il titolo è obbligatorio.");
    }
    let descrizione = upload.text("descrizione").unwrap_or_default();
    if descrizione.is_empty() {
        errors.add("descrizione", "La descrizione è obbligatoria.");
    }
    let voto = match upload.text("voto").map(|v| v.replace(',', ".")) {
        None => None,
        Some(v) => match v.parse::<f64>() {
            Ok(n) if (0.0..=10.0).contains(&n) => Some((n * 10.0).round() / 10.0),
            _ => {
                errors.add("voto", "Il voto deve essere un numero da 0 a 10.");
                None
            }
        },
    };
    // Nel database i sottotitolati sono "SUB-ITA" (come li salvava Django): "SUB" diventa "SUB-ITA"
    let mut lingua = upload.text("lingua").unwrap_or_else(|| "ITA".into()).to_uppercase();
    if lingua == "SUB" {
        lingua = "SUB-ITA".into();
    }
    if !matches!(lingua.as_str(), "ITA" | "SUB-ITA") {
        errors.add("lingua", "Lingua non valida: ITA o SUB-ITA.");
    }
    let trailer = errors.optional(upload, "trailer", 1000);
    if trailer.as_deref().is_some_and(|t| !t.starts_with("https://")) {
        errors.add("trailer", "Il trailer deve essere un link https://");
    }
    let streaming_url = if kind == Kind::Film { errors.video_url(upload, "streaming_url") } else { None };
    let mut generi = Vec::new();
    for value in upload.values("generi") {
        match value.parse::<i32>() {
            Ok(id) if !generi.contains(&id) => generi.push(id),
            Ok(_) => {}
            Err(_) => errors.add("generi", "Genere non valido."),
        }
    }
    if creating && upload.file_count("poster") == 0 {
        errors.add("poster", "Il poster è obbligatorio.");
    }
    let input = TitleInput {
        data_uscita: errors.optional(upload, "data_uscita", 20),
        durata: errors.optional(upload, "durata", 20),
        eta_consigliata: errors.optional(upload, "eta_consigliata", 20),
        qualita_video: errors.optional(upload, "qualita_video", 20),
        titolo,
        descrizione,
        voto,
        lingua,
        trailer,
        bozza: upload.flag("bozza"),
        generi,
        streaming_url,
    };
    errors.into_result()?;
    Ok(input)
}

async fn check_genres(state: &AppState, kind: Kind, generi: &[i32]) -> AppResult<()> {
    if generi.is_empty() {
        return Ok(());
    }
    let (table, ..) = kind.genre_tables();
    let (found,): (i64,) = sqlx::query_as(&format!("SELECT count(*) FROM {table} WHERE id = ANY($1)"))
        .bind(generi)
        .fetch_one(&state.pg)
        .await?;
    if found != generi.len() as i64 {
        return Err(AppError::field("generi", "Uno o più generi non esistono."));
    }
    Ok(())
}

/// Slug unico come Django: dal titolo, con un suffisso casuale se esiste già.
async fn unique_slug(state: &AppState, kind: Kind, titolo: &str) -> AppResult<String> {
    let base = util::slugify(titolo);
    let base = if base.is_empty() { util::random_alnum(12).to_lowercase() } else { base };
    let sql = format!("SELECT EXISTS(SELECT 1 FROM {} WHERE slug = $1)", kind.table());
    let (taken,): (bool,) = sqlx::query_as(&sql).bind(&base).fetch_one(&state.pg).await?;
    // Come gli slug già presenti (es. "alien-1-UIZRN8")
    Ok(if taken { format!("{base}-{}", util::random_alnum(6)) } else { base })
}

async fn replace_genres(tx: &mut Transaction<'_, Postgres>, kind: Kind, id: i32, generi: &[i32]) -> AppResult<()> {
    let (_, links, media_col, genre_col) = kind.genre_tables();
    sqlx::query(&format!("DELETE FROM {links} WHERE {media_col} = $1")).bind(id).execute(&mut **tx).await?;
    for genre in generi {
        sqlx::query(&format!("INSERT INTO {links} ({media_col}, {genre_col}) VALUES ($1, $2)"))
            .bind(id)
            .bind(genre)
            .execute(&mut **tx)
            .await?;
    }
    Ok(())
}

async fn insert_screenshots(tx: &mut Transaction<'_, Postgres>, kind: Kind, id: i32, paths: &[String]) -> AppResult<()> {
    let (table, fk) = kind.images_table();
    for path in paths {
        sqlx::query(&format!("INSERT INTO {table} (immagini, {fk}) VALUES ($1, $2)"))
            .bind(path)
            .bind(id)
            .execute(&mut **tx)
            .await?;
    }
    Ok(())
}

// ---------- Creazione ----------

/// `POST /api/admin/{kind}/` (multipart): crea un nuovo titolo.
///
/// Campi: `titolo`, `descrizione`, `voto`, `data_uscita`, `durata`, `lingua` (ITA/SUB),
/// `eta_consigliata`, `qualita_video`, `trailer`, `bozza`, `generi` (id, ripetibile),
/// `streaming_url` (solo film, link .m3u8). File: `poster` (obbligatorio), `background`,
/// `logo`, `screenshots` (ripetibile). Le immagini vengono convertite in WebP.
pub async fn create(
    State(state): State<AppState>,
    RequireStaff(staff): RequireStaff,
    Path(segment): Path<String>,
    multipart: Multipart,
) -> AppResult<impl IntoResponse> {
    let kind = kind_from(&segment)?;
    let mut upload = Upload::read(multipart).await?;
    upload.fetch_remote(&state).await?;
    let input = validate(kind, &upload, true)?;
    if upload.file_count("screenshots") > MAX_SCREENSHOTS {
        return Err(AppError::field("screenshots", format!("Al massimo {MAX_SCREENSHOTS} screenshot.")));
    }
    check_genres(&state, kind, &input.generi).await?;
    let slug = unique_slug(&state, kind, &input.titolo).await?;

    let mut saved = Saved::default();
    let result = async {
        let poster_bytes = upload.take_file("poster").ok_or_else(|| AppError::field("poster", "Il poster è obbligatorio."))?;
        let poster = save_image(&state, &mut saved, poster_bytes, images::POSTER, &slug, "poster").await?;
        let background = match upload.take_file("background") {
            Some(bytes) => Some(save_image(&state, &mut saved, bytes, images::BACKGROUND, &slug, "background").await?),
            None => None,
        };
        let logo = match upload.take_file("logo") {
            Some(bytes) => Some(save_image(&state, &mut saved, bytes, images::LOGO, &slug, "logo").await?),
            None => None,
        };
        let mut screenshots = Vec::new();
        for bytes in upload.take_files("screenshots") {
            screenshots.push(save_image(&state, &mut saved, bytes, images::SCREENSHOT, &slug, "screenshots").await?);
        }
        let streaming_link = match &input.streaming_url {
            Some(url) => {
                let (_, player) = streaming::create_link(&state, &input.titolo, url).await?;
                saved.players.push(player.clone());
                Some(player)
            }
            None => None,
        };

        let mut tx = state.pg.begin().await?;
        let film_column = if kind == Kind::Film { ", streaming_link" } else { "" };
        let film_value = if kind == Kind::Film { ", $16" } else { "" };
        let sql = format!(
            r#"INSERT INTO {table} (titolo, descrizione, aggiornato_in_data, creato_in_data, immagine_poster, voto, slug,
                   "età_consigliata", immagine_background, "qualità_video", data_uscita, lingua, visualizzazioni,
                   durata, trailer, bozza, id_meilisearch, logo{film_column})
               VALUES ($1, $2, now(), now(), $3, $4, $5, $6, $7, $8, $9, $10, 0, $11, $12, $13, $14, $15{film_value})
               RETURNING id"#,
            table = kind.table(),
        );
        let mut insert = sqlx::query_as::<_, (i32,)>(&sql)
            .bind(&input.titolo)
            .bind(&input.descrizione)
            .bind(&poster)
            .bind(input.voto)
            .bind(&slug)
            .bind(&input.eta_consigliata)
            .bind(&background)
            .bind(&input.qualita_video)
            .bind(&input.data_uscita)
            .bind(&input.lingua)
            .bind(&input.durata)
            .bind(&input.trailer)
            .bind(input.bozza)
            .bind(util::uuid_v4())
            .bind(&logo);
        if kind == Kind::Film {
            insert = insert.bind(&streaming_link);
        }
        let (id,) = insert.fetch_one(&mut *tx).await?;
        replace_genres(&mut tx, kind, id, &input.generi).await?;
        insert_screenshots(&mut tx, kind, id, &screenshots).await?;
        tx.commit().await?;
        Ok::<i32, AppError>(id)
    }
    .await;

    let id = match result {
        Ok(id) => id,
        Err(err) => {
            saved.rollback(&state).await;
            return Err(err);
        }
    };
    cache::invalidate_catalog(&state).await;
    tracing::info!(kind = kind.path(), id, staff = %staff.username, "nuovo titolo creato");

    let rows = repo::fetch_by_ids(&state.pg, kind, &[id], true).await?;
    let created = repo::assemble(&state, kind, rows, staff.profilo_id).await?.pop();
    Ok((StatusCode::CREATED, Json(created)))
}

// ---------- Modifica ----------

/// `POST /api/admin/{kind}/{id}/` (multipart): modifica un titolo. Stessi campi della creazione;
/// le immagini inviate sostituiscono quelle attuali. In più: `rimuovi_background`, `rimuovi_logo`,
/// `rimuovi_screenshot` (id, ripetibile). Per i film, `streaming_url` vuoto toglie il link.
pub async fn update(
    State(state): State<AppState>,
    RequireStaff(staff): RequireStaff,
    Path((segment, id)): Path<(String, i32)>,
    multipart: Multipart,
) -> AppResult<Json<EditTitle>> {
    let kind = kind_from(&segment)?;
    let current = load_row(&state, kind, id).await?;
    let mut upload = Upload::read(multipart).await?;
    upload.fetch_remote(&state).await?;
    let input = validate(kind, &upload, false)?;
    check_genres(&state, kind, &input.generi).await?;

    let existing = screenshot_rows(&state, kind, id).await?;
    let mut remove_ids: Vec<i32> = upload
        .values("rimuovi_screenshot")
        .iter()
        .filter_map(|v| v.parse().ok())
        .filter(|sid| existing.iter().any(|(id, _)| id == sid))
        .collect();
    remove_ids.sort_unstable();
    remove_ids.dedup();
    if existing.len() - remove_ids.len() + upload.file_count("screenshots") > MAX_SCREENSHOTS {
        return Err(AppError::field("screenshots", format!("Al massimo {MAX_SCREENSHOTS} screenshot in tutto.")));
    }

    let name = current.slug.clone().unwrap_or_else(|| input.titolo.clone());
    let mut saved = Saved::default();
    let mut old_link_to_delete: Option<String> = None;
    let result = async {
        let poster = match upload.take_file("poster") {
            Some(bytes) => Some(save_image(&state, &mut saved, bytes, images::POSTER, &name, "poster").await?),
            None => None,
        };
        let background = match upload.take_file("background") {
            Some(bytes) => Some(Some(save_image(&state, &mut saved, bytes, images::BACKGROUND, &name, "background").await?)),
            None if upload.flag("rimuovi_background") => Some(None),
            None => None,
        };
        let logo = match upload.take_file("logo") {
            Some(bytes) => Some(Some(save_image(&state, &mut saved, bytes, images::LOGO, &name, "logo").await?)),
            None if upload.flag("rimuovi_logo") => Some(None),
            None => None,
        };
        let mut new_screenshots = Vec::new();
        for bytes in upload.take_files("screenshots") {
            new_screenshots.push(save_image(&state, &mut saved, bytes, images::SCREENSHOT, &name, "screenshots").await?);
        }

        // Link del film: aggiorna quello esistente, lo crea o lo toglie
        let mut streaming_link = current.streaming_link.clone().filter(|p| !p.is_empty());
        if kind == Kind::Film {
            match (&input.streaming_url, &streaming_link) {
                (Some(url), Some(player)) => {
                    if !streaming::update_link(&state, player, url).await? {
                        let (_, new_player) = streaming::create_link(&state, &input.titolo, url).await?;
                        saved.players.push(new_player.clone());
                        streaming_link = Some(new_player);
                    }
                }
                (Some(url), None) => {
                    let (_, new_player) = streaming::create_link(&state, &input.titolo, url).await?;
                    saved.players.push(new_player.clone());
                    streaming_link = Some(new_player);
                }
                (None, Some(player)) => {
                    old_link_to_delete = Some(player.clone());
                    streaming_link = None;
                }
                (None, None) => {}
            }
        }

        let final_poster = poster.clone().or(current.immagine_poster.clone());
        let final_background = background.clone().unwrap_or(current.immagine_background.clone());
        let final_logo = logo.clone().unwrap_or(current.logo.clone());

        let mut tx = state.pg.begin().await?;
        let film_set = if kind == Kind::Film { ", streaming_link = $15" } else { "" };
        let sql = format!(
            r#"UPDATE {table} SET titolo = $1, descrizione = $2, voto = $3, data_uscita = $4, durata = $5, lingua = $6,
                   "età_consigliata" = $7, "qualità_video" = $8, trailer = $9, bozza = $10, immagine_poster = $11,
                   immagine_background = $12, logo = $13, aggiornato_in_data = now(){film_set}
               WHERE id = $14"#,
            table = kind.table(),
        );
        let mut query = sqlx::query(&sql)
            .bind(&input.titolo)
            .bind(&input.descrizione)
            .bind(input.voto)
            .bind(&input.data_uscita)
            .bind(&input.durata)
            .bind(&input.lingua)
            .bind(&input.eta_consigliata)
            .bind(&input.qualita_video)
            .bind(&input.trailer)
            .bind(input.bozza)
            .bind(&final_poster)
            .bind(&final_background)
            .bind(&final_logo)
            .bind(id);
        if kind == Kind::Film {
            query = query.bind(&streaming_link);
        }
        query.execute(&mut *tx).await?;
        replace_genres(&mut tx, kind, id, &input.generi).await?;
        let (images_table, images_fk) = kind.images_table();
        sqlx::query(&format!("DELETE FROM {images_table} WHERE {images_fk} = $1 AND id = ANY($2)"))
            .bind(id)
            .bind(&remove_ids)
            .execute(&mut *tx)
            .await?;
        insert_screenshots(&mut tx, kind, id, &new_screenshots).await?;
        tx.commit().await?;

        // File non più usati (solo dopo il salvataggio riuscito)
        let mut obsolete: Vec<String> = Vec::new();
        if poster.is_some() {
            obsolete.extend(current.immagine_poster.clone());
        }
        if background.is_some() {
            obsolete.extend(current.immagine_background.clone());
        }
        if logo.is_some() {
            obsolete.extend(current.logo.clone());
        }
        obsolete.extend(existing.iter().filter(|(sid, _)| remove_ids.contains(sid)).filter_map(|(_, p)| p.clone()));
        Ok::<Vec<String>, AppError>(obsolete)
    }
    .await;

    let obsolete = match result {
        Ok(obsolete) => obsolete,
        Err(err) => {
            saved.rollback(&state).await;
            return Err(err);
        }
    };
    delete_managed(&state, obsolete).await;
    if let Some(player) = old_link_to_delete {
        streaming::delete_links(&state, &[player]).await?;
    }
    cache::invalidate_catalog(&state).await;
    tracing::info!(kind = kind.path(), id, staff = %staff.username, "titolo modificato");
    Ok(Json(edit_payload(&state, kind, id).await?))
}

// ---------- Eliminazione ----------

/// Cancella i riferimenti generici (es. "continua a guardare") a una serie di oggetti.
async fn delete_generic(tx: &mut Transaction<'_, Postgres>, content_type: (&str, &str), ids: &[i32]) -> AppResult<()> {
    if ids.is_empty() {
        return Ok(());
    }
    for table in ["core_riprendivideo", "core_illusionevoto"] {
        sqlx::query(&format!(
            "DELETE FROM {table} WHERE object_id = ANY($3) AND content_type_id = \
             (SELECT id FROM django_content_type WHERE app_label = $1 AND model = $2)"
        ))
        .bind(content_type.0)
        .bind(content_type.1)
        .bind(ids)
        .execute(&mut **tx)
        .await?;
    }
    Ok(())
}

/// `DELETE /api/admin/{kind}/{id}/`: elimina un titolo con tutto ciò che lo riguarda
/// (commenti, preferiti, generi, screenshot, stagioni, episodi, link video, immagini).
pub async fn remove(State(state): State<AppState>, RequireStaff(staff): RequireStaff, Path((segment, id)): Path<(String, i32)>) -> AppResult<StatusCode> {
    let kind = kind_from(&segment)?;
    let row = load_row(&state, kind, id).await?;
    let screenshots = screenshot_rows(&state, kind, id).await?;
    let (seasons, episodes, specials) = season_rows(&state, kind, id).await?;

    let mut files: Vec<String> = [row.immagine_poster.clone(), row.immagine_background.clone(), row.logo.clone()].into_iter().flatten().collect();
    files.extend(screenshots.iter().filter_map(|(_, p)| p.clone()));
    files.extend(episodes.iter().filter_map(|e| e.5.clone()));
    files.extend(specials.iter().filter_map(|s| s.4.clone()));
    let mut players: Vec<String> = row.streaming_link.clone().into_iter().collect();
    players.extend(episodes.iter().map(|e| e.4.clone()));
    players.extend(specials.iter().map(|s| s.3.clone()));

    let mut tx = state.pg.begin().await?;
    let (fav_table, fav_fk) = kind.favorites_table();
    let (later_table, later_fk) = kind.watch_later_table();
    let (reports_table, reports_fk) = kind.reports_table();
    let (_, genre_links, genre_media_col, _) = kind.genre_tables();
    let (images_table, images_fk) = kind.images_table();
    for sql in [
        format!(
            "DELETE FROM lc_comment_reports WHERE kind = '{}' AND comment_id IN (SELECT id FROM {} WHERE media_id = $1)",
            kind.path(),
            kind.comments_table()
        ),
        format!("DELETE FROM {} WHERE media_id = $1", kind.comments_table()),
        format!("DELETE FROM {reports_table} WHERE {reports_fk} = $1"),
        format!("DELETE FROM {fav_table} WHERE {fav_fk} = $1"),
        format!("DELETE FROM {later_table} WHERE {later_fk} = $1"),
        format!("DELETE FROM {genre_links} WHERE {genre_media_col} = $1"),
        format!("DELETE FROM {images_table} WHERE {images_fk} = $1"),
    ] {
        sqlx::query(&sql).bind(id).execute(&mut *tx).await?;
    }
    let (media_ct, episode_ct) = kind.content_types();
    if let Some(tables) = kind.season_tables() {
        let season_ids: Vec<i32> = seasons.iter().map(|s| s.0).collect();
        let episode_ids: Vec<i32> = episodes.iter().map(|e| e.0).collect();
        sqlx::query(&format!("DELETE FROM {} WHERE stagione_id = ANY($1)", tables.episodes))
            .bind(&season_ids)
            .execute(&mut *tx)
            .await?;
        if kind == Kind::Anime {
            let special_ids: Vec<i32> = specials.iter().map(|s| s.0).collect();
            sqlx::query(r#"DELETE FROM "Anime_specialivideo" WHERE stagione_id = ANY($1)"#)
                .bind(&season_ids)
                .execute(&mut *tx)
                .await?;
            delete_generic(&mut tx, ("Anime", "specialivideo"), &special_ids).await?;
        }
        if let Some(ct) = episode_ct {
            delete_generic(&mut tx, ct, &episode_ids).await?;
        }
        sqlx::query(&format!("DELETE FROM {} WHERE {} = $1", tables.seasons, tables.season_fk))
            .bind(id)
            .execute(&mut *tx)
            .await?;
    }
    delete_generic(&mut tx, media_ct, &[id]).await?;
    // Tabella di questo backend: avvisi dei nuovi episodi
    sqlx::query("DELETE FROM lc_episode_marks WHERE kind = $1 AND media_id = $2")
        .bind(kind.path())
        .bind(id)
        .execute(&mut *tx)
        .await?;
    sqlx::query(&format!("DELETE FROM {} WHERE id = $1", kind.table())).bind(id).execute(&mut *tx).await?;
    tx.commit().await?;

    // Dopo la cancellazione dal catalogo: link video e file creati da questo backend
    streaming::delete_links(&state, &players).await?;
    delete_managed(&state, files).await;
    cache::invalidate_catalog(&state).await;
    tracing::info!(kind = kind.path(), id, titolo = %row.titolo, staff = %staff.username, "titolo eliminato");
    Ok(StatusCode::NO_CONTENT)
}
