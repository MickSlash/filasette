//! Righe lette dal database e strutture JSON in uscita (stessi nomi di campo di Django).

use chrono::{DateTime, Utc};
use serde::Serialize;

/// Una riga di film, anime o serie TV (le colonne hanno gli stessi nomi nelle tre tabelle).
#[derive(Debug, sqlx::FromRow)]
pub struct MediaRow {
    pub id: i32,
    pub titolo: String,
    pub descrizione: String,
    pub aggiornato_in_data: DateTime<Utc>,
    pub creato_in_data: Option<DateTime<Utc>>,
    pub immagine_poster: Option<String>,
    pub immagine_background: Option<String>,
    pub logo: Option<String>,
    pub voto: Option<f64>,
    pub slug: Option<String>,
    pub eta_consigliata: Option<String>,
    pub qualita_video: Option<String>,
    pub data_uscita: Option<String>,
    pub lingua: String,
    pub visualizzazioni: i32,
    pub durata: Option<String>,
    pub trailer: Option<String>,
    pub bozza: bool,
    pub id_meilisearch: Option<String>,
    /// URL del player (solo film)
    pub streaming_link: Option<String>,
}

/// Elenco delle colonne per le SELECT sui contenuti (alias `m`).
pub fn media_columns(streaming_column: &str) -> String {
    format!(
        r#"m.id, m.titolo, m.descrizione, m.aggiornato_in_data, m.creato_in_data, m.immagine_poster,
           m.immagine_background, m.logo, m.voto, m.slug, m."età_consigliata" AS eta_consigliata,
           m."qualità_video" AS qualita_video, m.data_uscita, m.lingua, m.visualizzazioni, m.durata,
           m.trailer, m.bozza, m.id_meilisearch, {streaming_column} AS streaming_link"#
    )
}

#[derive(Debug, Serialize)]
pub struct GenreOut {
    pub id: i32,
    pub absolute_url: String,
    pub genere: String,
}

#[derive(Debug, Serialize)]
pub struct ImageOut {
    pub id: i32,
    pub immagini: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct LinkOut {
    pub link_embedded: String,
}

#[derive(Debug, Serialize)]
pub struct CommentImageOut {
    pub id: i32,
    pub immagine_animata: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct CommentAuthorOut {
    pub user: String,
    pub immagine_profilo: Option<String>,
    pub immagine_mini_profilo: Option<String>,
    pub background_image: Option<String>,
    pub bordo_profilo: Option<String>,
    pub commento_immagine: Option<CommentImageOut>,
    /// Badge in vetrina (`famiglia:livello` o la chiave di uno speciale).
    pub badge: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct CommentOut {
    pub id: i32,
    pub utente: CommentAuthorOut,
    pub media: String,
    pub commento: String,
    pub data_commento: String,
}

#[derive(Debug, Serialize)]
pub struct EpisodeOut {
    pub id: i32,
    pub streaming_link: Vec<LinkOut>,
    pub link_episodelc: Option<String>,
    pub is_completed: bool,
    pub numero_episodio: i32,
    pub nome_episodio: String,
    pub thumbnail: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct SpecialOut {
    pub id: i32,
    pub nome_episodio: String,
    pub streaming_link: Vec<LinkOut>,
    pub link_episodelc: Option<String>,
    pub is_completed: bool,
    pub titolo: String,
    pub thumbnail: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct SeasonOut {
    pub id: i32,
    pub stagione: Vec<EpisodeOut>,
    /// Solo anime
    #[serde(skip_serializing_if = "Option::is_none")]
    pub stagione_speciali: Option<Vec<SpecialOut>>,
    pub numero_stagione: i32,
}

/// Campi che cambiano tra film, anime e serie TV.
#[derive(Debug, Serialize)]
#[serde(untagged)]
pub enum KindFields {
    Film { streaming_link: Vec<LinkOut>, link_episodelc: Option<String> },
    Anime { animestagioni: Vec<SeasonOut> },
    SerieTv { seriestagioni: Vec<SeasonOut> },
}

#[derive(Debug, Serialize)]
pub struct MediaOut {
    pub id: i32,
    pub genere: Vec<GenreOut>,
    pub absolute_url: String,
    #[serde(flatten)]
    pub kind_fields: KindFields,
    pub is_completed: bool,
    pub is_favorite: bool,
    pub immagini_screenshot: Vec<ImageOut>,
    pub commenti: Vec<CommentOut>,
    pub id_meilisearch: Option<String>,
    pub titolo: String,
    pub descrizione: String,
    #[serde(rename = "qualità_video")]
    pub qualita_video: Option<String>,
    #[serde(rename = "età_consigliata")]
    pub eta_consigliata: Option<String>,
    pub immagine_background: Option<String>,
    pub immagine_poster: Option<String>,
    pub logo: Option<String>,
    pub lingua: String,
    pub voto: Option<f64>,
    pub data_uscita: Option<String>,
    pub durata: Option<String>,
    pub trailer: Option<String>,
    pub visualizzazioni: i32,
    pub bozza: bool,
    pub slug: Option<String>,
    pub creato_in_data: Option<String>,
    pub aggiornato_in_data: String,
}

/// Risposta paginata come `PageNumberPagination` di DRF.
#[derive(Debug, Serialize)]
pub struct Page<T> {
    pub count: i64,
    pub next: Option<String>,
    pub previous: Option<String>,
    pub results: Vec<T>,
}
