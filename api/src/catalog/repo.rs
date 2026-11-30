//! Query del catalogo. Ogni pagina di risultati costa un numero fisso di query
//! (contenuti + generi + screenshot + commenti + stagioni + episodi + speciali + link),
//! indipendente dal numero di titoli ed episodi: niente "N+1".

use std::collections::{HashMap, HashSet};

use chrono::{DateTime, Utc};
use sqlx::{PgPool, Postgres, QueryBuilder};

use super::{
    kind::Kind,
    model::*,
};
use crate::{error::AppResult, fmt, state::AppState, streaming};

pub const PAGE_SIZE: i64 = 20;

/// Filtri delle liste, come le view `FilmAPIView`/`AnimeAPIView`/`SerieTVAPIView` di Django.
#[derive(Debug, Default)]
pub struct ListFilters {
    pub voto: Option<f64>,
    pub generi: Option<Vec<String>>,
    /// Solo anime (come in Django)
    pub lingua: Option<String>,
    pub order_by: String,
    /// Le bozze sono visibili solo allo staff
    pub include_drafts: bool,
}

/// Ordinamenti ammessi da Django; qualsiasi altro valore diventa `-voto`.
pub fn normalize_order(order_by: Option<&str>) -> &'static str {
    match order_by {
        Some("voto") => "voto",
        Some("data_uscita") => "data_uscita",
        Some("-data_uscita") => "-data_uscita",
        Some("titolo") => "titolo",
        Some("-titolo") => "-titolo",
        Some("popular") => "popular",
        Some("-popular") => "-popular",
        _ => "-voto",
    }
}

fn order_clause(order_by: &str) -> &'static str {
    // PostgreSQL mette i NULL in fondo con ASC e in cima con DESC, come l'ORDER BY di Django
    match order_by {
        "voto" => "m.voto ASC",
        "data_uscita" => "m.data_uscita ASC",
        "-data_uscita" => "m.data_uscita DESC",
        "titolo" => "m.titolo ASC",
        "-titolo" => "m.titolo DESC",
        "popular" => "m.visualizzazioni DESC",
        "-popular" => "m.visualizzazioni ASC",
        _ => "m.voto DESC",
    }
}

fn push_where(qb: &mut QueryBuilder<'_, Postgres>, kind: Kind, filters: &ListFilters) {
    qb.push(" WHERE TRUE");
    if !filters.include_drafts {
        qb.push(" AND NOT m.bozza");
    }
    if let Some(voto) = filters.voto {
        qb.push(" AND m.voto >= ").push_bind(voto);
    }
    if kind == Kind::Anime {
        if let Some(lingua) = &filters.lingua {
            // Sottotitolati: "SUB-ITA" come nel database di Django ("SUB" per sicurezza)
            if matches!(lingua.to_uppercase().as_str(), "SUB" | "SUB-ITA") {
                qb.push(" AND upper(m.lingua) IN ('SUB-ITA', 'SUB')");
            } else {
                qb.push(" AND lower(m.lingua) = lower(").push_bind(lingua.clone()).push(")");
            }
        }
    }
    if let Some(generi) = &filters.generi {
        let (genres, links, media_col, genre_col) = kind.genre_tables();
        qb.push(format!(
            " AND EXISTS (SELECT 1 FROM {links} mg JOIN {genres} g ON g.id = mg.{genre_col} \
             WHERE mg.{media_col} = m.id AND g.genere = ANY("
        ))
        .push_bind(generi.clone())
        .push("))");
    }
}

/// Una pagina della lista: (totale, righe).
pub async fn fetch_page(pg: &PgPool, kind: Kind, filters: &ListFilters, page: i64) -> AppResult<(i64, Vec<MediaRow>)> {
    let mut count_query = QueryBuilder::new(format!("SELECT count(*) FROM {} m", kind.table()));
    push_where(&mut count_query, kind, filters);
    let count: i64 = count_query.build_query_scalar().fetch_one(pg).await?;

    let mut rows_query = QueryBuilder::new(format!(
        "SELECT {} FROM {} m",
        media_columns(kind.streaming_column()),
        kind.table()
    ));
    push_where(&mut rows_query, kind, filters);
    rows_query
        .push(format!(" ORDER BY {}, m.id LIMIT ", order_clause(&filters.order_by)))
        .push_bind(PAGE_SIZE)
        .push(" OFFSET ")
        .push_bind((page - 1) * PAGE_SIZE);
    let rows = rows_query.build_query_as::<MediaRow>().fetch_all(pg).await?;
    Ok((count, rows))
}

pub async fn fetch_by_slug(pg: &PgPool, kind: Kind, slug: &str, include_drafts: bool) -> AppResult<Option<MediaRow>> {
    let sql = format!(
        "SELECT {} FROM {} m WHERE m.slug = $1 {} LIMIT 1",
        media_columns(kind.streaming_column()),
        kind.table(),
        if include_drafts { "" } else { "AND NOT m.bozza" }
    );
    Ok(sqlx::query_as::<_, MediaRow>(&sql).bind(slug).fetch_optional(pg).await?)
}

type CommentRow = (
    i32,
    Option<i32>,
    String,
    DateTime<Utc>,
    String,
    String,
    String,
    String,
    Option<String>,
    Option<i32>,
    Option<String>,
    Option<String>,
);
type SeasonRow = (i32, i32, i32);
type EpisodeRow = (i32, i32, String, String, Option<String>, i32);
type SpecialRow = (i32, String, String, Option<String>, i32);
type SeasonData = (Vec<SeasonRow>, Vec<EpisodeRow>, Vec<SpecialRow>);

async fn load_genres(pg: &PgPool, kind: Kind, ids: &[i32]) -> AppResult<Vec<(i32, i32, String)>> {
    let (genres, links, media_col, genre_col) = kind.genre_tables();
    let sql = format!(
        "SELECT mg.{media_col}, g.id, g.genere FROM {links} mg JOIN {genres} g ON g.id = mg.{genre_col} \
         WHERE mg.{media_col} = ANY($1) ORDER BY g.id"
    );
    Ok(sqlx::query_as(&sql).bind(ids).fetch_all(pg).await?)
}

async fn load_images(pg: &PgPool, kind: Kind, ids: &[i32]) -> AppResult<Vec<(i32, i32, Option<String>)>> {
    let (table, fk) = kind.images_table();
    let sql = format!("SELECT {fk}, id, immagini FROM {table} WHERE {fk} = ANY($1) ORDER BY id");
    Ok(sqlx::query_as(&sql).bind(ids).fetch_all(pg).await?)
}

async fn load_comments(pg: &PgPool, kind: Kind, ids: &[i32]) -> AppResult<Vec<CommentRow>> {
    let sql = format!(
        r#"SELECT c.id, c.media_id, c.commento, c.data_commento, u.username, p.immagine_profilo,
                  p.immagine_mini_profilo, p.background_image, p.bordo_profilo, cp.id, cp.immagine_animata,
                  (SELECT bs.vetrina FROM lc_badge_state bs WHERE bs.profilo_id = p.id)
           FROM {} c
           JOIN core_profilo p ON p.id = c.utente_id
           JOIN auth_user u ON u.id = p.user_id
           LEFT JOIN core_commentoprofilo cp ON cp.id = p.commento_immagine_id
           WHERE c.media_id = ANY($1)
           ORDER BY c.data_commento DESC, c.id DESC"#,
        kind.comments_table()
    );
    Ok(sqlx::query_as(&sql).bind(ids).fetch_all(pg).await?)
}

async fn load_seasons(pg: &PgPool, kind: Kind, ids: &[i32]) -> AppResult<SeasonData> {
    let Some(tables) = kind.season_tables() else {
        return Ok((Vec::new(), Vec::new(), Vec::new()));
    };
    let seasons: Vec<SeasonRow> = sqlx::query_as(&format!(
        "SELECT {fk}, id, numero_stagione FROM {table} WHERE {fk} = ANY($1) ORDER BY numero_stagione, id",
        fk = tables.season_fk,
        table = tables.seasons
    ))
    .bind(ids)
    .fetch_all(pg)
    .await?;
    let season_ids: Vec<i32> = seasons.iter().map(|s| s.1).collect();

    let episodes_sql = format!(
        "SELECT id, numero_episodio, streaming_link, nome_episodio, thumbnail, stagione_id \
         FROM {} WHERE stagione_id = ANY($1) ORDER BY numero_episodio, id",
        tables.episodes
    );
    let episodes = sqlx::query_as::<_, EpisodeRow>(&episodes_sql).bind(&season_ids).fetch_all(pg);
    let specials = async {
        if kind == Kind::Anime {
            sqlx::query_as::<_, SpecialRow>(
                r#"SELECT id, titolo, streaming_link, thumbnail, stagione_id
                   FROM "Anime_specialivideo" WHERE stagione_id = ANY($1) ORDER BY id"#,
            )
            .bind(&season_ids)
            .fetch_all(pg)
            .await
        } else {
            Ok(Vec::new())
        }
    };
    let (episodes, specials) = tokio::try_join!(episodes, specials)?;
    Ok((seasons, episodes, specials))
}

async fn load_favorites(pg: &PgPool, kind: Kind, ids: &[i32], profilo: Option<i32>) -> AppResult<HashSet<i32>> {
    let Some(profilo) = profilo else { return Ok(HashSet::new()) };
    let (table, fk) = kind.favorites_table();
    let sql = format!("SELECT {fk} FROM {table} WHERE profilo_id = $1 AND {fk} = ANY($2)");
    let rows: Vec<(i32,)> = sqlx::query_as(&sql).bind(profilo).bind(ids).fetch_all(pg).await?;
    Ok(rows.into_iter().map(|(id,)| id).collect())
}

/// Film, episodi e speciali che il profilo ha già visto (`core_riprendivideo` completati), fra quelli dati.
async fn load_completed(
    pg: &PgPool,
    kind: Kind,
    ids: &[i32],
    episode_ids: &[i32],
    special_ids: &[i32],
    profilo: Option<i32>,
) -> AppResult<(HashSet<i32>, HashSet<i32>, HashSet<i32>)> {
    let mut done = (HashSet::new(), HashSet::new(), HashSet::new());
    let Some(profilo) = profilo else { return Ok(done) };
    let ((app, media_model), _) = kind.content_types();
    let rows: Vec<(String, i32)> = sqlx::query_as(
        r#"SELECT ct.model, r.object_id FROM core_riprendivideo r JOIN django_content_type ct ON ct.id = r.content_type_id
           WHERE r.utente_id = $1 AND r.completed AND ct.app_label = $2
             AND ((ct.model = $3 AND r.object_id = ANY($4)) OR (ct.model = 'episodi' AND r.object_id = ANY($5))
                  OR (ct.model = 'specialivideo' AND r.object_id = ANY($6)))"#,
    )
    .bind(profilo)
    .bind(app)
    .bind(media_model)
    .bind(ids)
    .bind(episode_ids)
    .bind(special_ids)
    .fetch_all(pg)
    .await?;
    for (model, id) in rows {
        match model.as_str() {
            "episodi" => done.1.insert(id),
            "specialivideo" => done.2.insert(id),
            _ => done.0.insert(id),
        };
    }
    Ok(done)
}

/// Costruisce il JSON dei contenuti, nello stesso ordine delle righe ricevute.
/// `profilo` = profilo dell'utente loggato, per i campi `is_favorite` e `is_completed`.
pub async fn assemble(state: &AppState, kind: Kind, rows: Vec<MediaRow>, profilo: Option<i32>) -> AppResult<Vec<MediaOut>> {
    if rows.is_empty() {
        return Ok(Vec::new());
    }
    let pg = &state.pg;
    let media = state.cfg.media_base_url.as_str();
    let tz = state.cfg.timezone;
    let ids: Vec<i32> = rows.iter().map(|r| r.id).collect();

    let (genres, images, comments, (seasons, episodes, specials), favorites) = tokio::try_join!(
        load_genres(pg, kind, &ids),
        load_images(pg, kind, &ids),
        load_comments(pg, kind, &ids),
        load_seasons(pg, kind, &ids),
        load_favorites(pg, kind, &ids, profilo),
    )?;
    let episode_ids: Vec<i32> = episodes.iter().map(|e| e.0).collect();
    let special_ids: Vec<i32> = specials.iter().map(|s| s.0).collect();
    let (films_done, episodes_done, specials_done) = load_completed(pg, kind, &ids, &episode_ids, &special_ids, profilo).await?;
    // Anime e serie sono visti quando lo sono tutti gli episodi (gli speciali non contano), come nel profilo
    let season_media: HashMap<i32, i32> = seasons.iter().map(|(media_id, id, _)| (*id, *media_id)).collect();
    let mut episode_count: HashMap<i32, (usize, usize)> = HashMap::new();
    for (id, .., season_id) in &episodes {
        if let Some(media_id) = season_media.get(season_id) {
            let entry = episode_count.entry(*media_id).or_default();
            entry.0 += 1;
            entry.1 += usize::from(episodes_done.contains(id));
        }
    }
    let title_done = |id: i32| match kind {
        Kind::Film => films_done.contains(&id),
        _ => episode_count.get(&id).is_some_and(|(all, done)| *all > 0 && done == all),
    };

    // Link video (pubblici): una sola query per tutta la pagina
    let mut players: Vec<&str> = rows.iter().filter_map(|r| r.streaming_link.as_deref()).collect();
    players.extend(episodes.iter().map(|e| e.2.as_str()));
    players.extend(specials.iter().map(|s| s.2.as_str()));
    let links = streaming::links_for(state, &players).await?;
    let links_out = |player: Option<&str>| -> Vec<LinkOut> {
        player
            .and_then(|p| links.get(p))
            .map(|list| list.iter().map(|l| LinkOut { link_embedded: l.clone() }).collect())
            .unwrap_or_default()
    };

    let mut genres_by: HashMap<i32, Vec<GenreOut>> = HashMap::new();
    for (media_id, id, genere) in genres {
        genres_by.entry(media_id).or_default().push(GenreOut { id, absolute_url: kind.genre_url(&genere), genere });
    }
    let mut images_by: HashMap<i32, Vec<ImageOut>> = HashMap::new();
    for (media_id, id, path) in images {
        images_by.entry(media_id).or_default().push(ImageOut { id, immagini: fmt::media_url(media, path.as_deref()) });
    }
    let titles: HashMap<i32, &str> = rows.iter().map(|r| (r.id, r.titolo.as_str())).collect();
    let mut comments_by: HashMap<i32, Vec<CommentOut>> = HashMap::new();
    for (id, media_id, commento, data, user, img, mini, bg, bordo, cp_id, animata, badge) in comments {
        let Some(media_id) = media_id else { continue };
        comments_by.entry(media_id).or_default().push(CommentOut {
            id,
            utente: CommentAuthorOut {
                user,
                immagine_profilo: fmt::media_url(media, Some(&img)),
                immagine_mini_profilo: fmt::media_url(media, Some(&mini)),
                background_image: fmt::media_url(media, Some(&bg)),
                bordo_profilo: bordo.filter(|b| !b.is_empty()),
                commento_immagine: cp_id.map(|id| CommentImageOut { id, immagine_animata: fmt::media_url(media, animata.as_deref()) }),
                badge,
            },
            media: titles.get(&media_id).copied().unwrap_or_default().to_string(),
            commento,
            data_commento: fmt::datetime(data, tz),
        });
    }

    let mut episodes_by: HashMap<i32, Vec<EpisodeOut>> = HashMap::new();
    for (id, numero, player, nome, thumb, season_id) in &episodes {
        episodes_by.entry(*season_id).or_default().push(EpisodeOut {
            id: *id,
            streaming_link: links_out(Some(player)),
            link_episodelc: None,
            is_completed: episodes_done.contains(id),
            numero_episodio: *numero,
            nome_episodio: nome.clone(),
            thumbnail: fmt::media_url(media, thumb.as_deref()),
        });
    }
    let mut specials_by: HashMap<i32, Vec<SpecialOut>> = HashMap::new();
    for (id, titolo, player, thumb, season_id) in &specials {
        specials_by.entry(*season_id).or_default().push(SpecialOut {
            id: *id,
            nome_episodio: titolo.clone(),
            streaming_link: links_out(Some(player)),
            link_episodelc: None,
            is_completed: specials_done.contains(id),
            titolo: titolo.clone(),
            thumbnail: fmt::media_url(media, thumb.as_deref()),
        });
    }
    let mut seasons_by: HashMap<i32, Vec<SeasonOut>> = HashMap::new();
    for (media_id, id, numero) in seasons {
        seasons_by.entry(media_id).or_default().push(SeasonOut {
            id,
            stagione: episodes_by.remove(&id).unwrap_or_default(),
            stagione_speciali: (kind == Kind::Anime).then(|| specials_by.remove(&id).unwrap_or_default()),
            numero_stagione: numero,
        });
    }

    Ok(rows
        .into_iter()
        .map(|row| {
            let kind_fields = match kind {
                Kind::Film => KindFields::Film { streaming_link: links_out(row.streaming_link.as_deref()), link_episodelc: None },
                Kind::Anime => KindFields::Anime { animestagioni: seasons_by.remove(&row.id).unwrap_or_default() },
                Kind::SerieTv => KindFields::SerieTv { seriestagioni: seasons_by.remove(&row.id).unwrap_or_default() },
            };
            MediaOut {
                id: row.id,
                genere: genres_by.remove(&row.id).unwrap_or_default(),
                absolute_url: kind.absolute_url(row.slug.as_deref().unwrap_or_default()),
                kind_fields,
                is_completed: title_done(row.id),
                is_favorite: favorites.contains(&row.id),
                immagini_screenshot: images_by.remove(&row.id).unwrap_or_default(),
                commenti: comments_by.remove(&row.id).unwrap_or_default(),
                id_meilisearch: row.id_meilisearch,
                titolo: row.titolo,
                descrizione: row.descrizione,
                qualita_video: row.qualita_video,
                eta_consigliata: row.eta_consigliata,
                immagine_background: fmt::media_url(media, row.immagine_background.as_deref()),
                immagine_poster: fmt::media_url(media, row.immagine_poster.as_deref()),
                logo: fmt::media_url(media, row.logo.as_deref()),
                lingua: row.lingua,
                voto: row.voto,
                data_uscita: row.data_uscita,
                durata: row.durata,
                trailer: row.trailer,
                visualizzazioni: row.visualizzazioni,
                bozza: row.bozza,
                slug: row.slug,
                creato_in_data: row.creato_in_data.map(|d| fmt::datetime(d, tz)),
                aggiornato_in_data: fmt::datetime(row.aggiornato_in_data, tz),
            }
        })
        .collect())
}

/// Poster dei primi 60 contenuti pubblicati (per gli sfondi delle pagine catalogo).
pub async fn poster_urls(state: &AppState, kind: Kind) -> AppResult<Vec<String>> {
    let sql = format!("SELECT immagine_poster FROM {} WHERE NOT bozza ORDER BY id LIMIT 60", kind.table());
    let rows: Vec<(Option<String>,)> = sqlx::query_as(&sql).fetch_all(&state.pg).await?;
    Ok(rows
        .into_iter()
        .filter_map(|(p,)| fmt::media_url(&state.cfg.media_base_url, p.as_deref()))
        .collect())
}

/// Contenuti per id (qualsiasi ordine), per le liste miste e i preferiti.
pub async fn fetch_by_ids(pg: &PgPool, kind: Kind, ids: &[i32], include_drafts: bool) -> AppResult<Vec<MediaRow>> {
    if ids.is_empty() {
        return Ok(Vec::new());
    }
    let sql = format!(
        "SELECT {} FROM {} m WHERE m.id = ANY($1) {}",
        media_columns(kind.streaming_column()),
        kind.table(),
        if include_drafts { "" } else { "AND NOT m.bozza" }
    );
    Ok(sqlx::query_as::<_, MediaRow>(&sql).bind(ids).fetch_all(pg).await?)
}

/// Contenuti pubblicati di tutti i tipi ordinati per `visualizzazioni` o `creato_in_data`
/// (come `FilterMediaAPI` di Django): restituisce (tipo, id) in ordine.
pub async fn media_filter_ids(pg: &PgPool, by_recent: bool, limit: i64) -> AppResult<Vec<(String, i32)>> {
    let column = if by_recent { "creato_in_data" } else { "visualizzazioni::bigint" };
    let key_type = if by_recent { "timestamptz" } else { "bigint" };
    let sql = format!(
        r#"SELECT kind, id FROM (
               SELECT 'film' AS kind, id, {column}::{key_type} AS k FROM "Film_film" WHERE NOT bozza
               UNION ALL SELECT 'anime', id, {column}::{key_type} FROM "Anime_anime" WHERE NOT bozza
               UNION ALL SELECT 'serietv', id, {column}::{key_type} FROM "SerieTV_serietv" WHERE NOT bozza
           ) t ORDER BY k DESC NULLS LAST, id DESC LIMIT $1"#
    );
    Ok(sqlx::query_as(&sql).bind(limit).fetch_all(pg).await?)
}

/// Commento dell'elenco "ultimi commenti", con il tipo di contenuto.
#[derive(Debug, serde::Serialize)]
pub struct LatestCommentOut {
    #[serde(flatten)]
    pub comment: CommentOut,
    pub content_type: &'static str,
}

/// Ultimi commenti di film, anime e serie insieme (al massimo `limit`).
pub async fn latest_comments(state: &AppState, limit: i64) -> AppResult<Vec<LatestCommentOut>> {
    let mut parts = Vec::new();
    for kind in Kind::ALL {
        parts.push(format!(
            r#"SELECT '{path}' AS content_type, c.id, m.titolo, c.commento, c.data_commento, u.username,
                      p.immagine_profilo, p.immagine_mini_profilo, p.background_image, p.bordo_profilo,
                      cp.id AS cp_id, cp.immagine_animata,
                      (SELECT bs.vetrina FROM lc_badge_state bs WHERE bs.profilo_id = p.id) AS badge
               FROM {comments} c
               JOIN {media} m ON m.id = c.media_id
               JOIN core_profilo p ON p.id = c.utente_id
               JOIN auth_user u ON u.id = p.user_id
               LEFT JOIN core_commentoprofilo cp ON cp.id = p.commento_immagine_id"#,
            path = kind.path(),
            comments = kind.comments_table(),
            media = kind.table(),
        ));
    }
    let sql = format!("{} ORDER BY data_commento DESC, id DESC LIMIT $1", parts.join(" UNION ALL "));
    type Row = (String, i32, String, String, DateTime<Utc>, String, String, String, String, Option<String>, Option<i32>, Option<String>, Option<String>);
    let rows: Vec<Row> = sqlx::query_as(&sql).bind(limit).fetch_all(&state.pg).await?;
    let media = state.cfg.media_base_url.as_str();
    Ok(rows
        .into_iter()
        .map(|(content_type, id, titolo, commento, data, user, img, mini, bg, bordo, cp_id, animata, badge)| LatestCommentOut {
            comment: CommentOut {
                id,
                utente: CommentAuthorOut {
                    user,
                    immagine_profilo: fmt::media_url(media, Some(&img)),
                    immagine_mini_profilo: fmt::media_url(media, Some(&mini)),
                    background_image: fmt::media_url(media, Some(&bg)),
                    bordo_profilo: bordo.filter(|b| !b.is_empty()),
                    commento_immagine: cp_id.map(|id| CommentImageOut { id, immagine_animata: fmt::media_url(media, animata.as_deref()) }),
                    badge,
                },
                media: titolo,
                commento,
                data_commento: fmt::datetime(data, state.cfg.timezone),
            },
            content_type: match content_type.as_str() {
                "film" => "film",
                "anime" => "anime",
                _ => "serietv",
            },
        })
        .collect())
}
