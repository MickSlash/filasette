/// Tipo di contenuto del catalogo, con i nomi delle tabelle Django corrispondenti.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum Kind {
    Film,
    Anime,
    SerieTv,
}

/// Tabelle delle stagioni e degli episodi (solo anime e serie TV).
pub struct SeasonTables {
    pub seasons: &'static str,
    pub season_fk: &'static str,
    pub episodes: &'static str,
}

impl Kind {
    pub fn from_path(segment: &str) -> Option<Self> {
        match segment {
            "film" => Some(Self::Film),
            "anime" => Some(Self::Anime),
            "serietv" => Some(Self::SerieTv),
            _ => None,
        }
    }

    pub fn path(self) -> &'static str {
        match self {
            Self::Film => "film",
            Self::Anime => "anime",
            Self::SerieTv => "serietv",
        }
    }

    pub fn table(self) -> &'static str {
        match self {
            Self::Film => r#""Film_film""#,
            Self::Anime => r#""Anime_anime""#,
            Self::SerieTv => r#""SerieTV_serietv""#,
        }
    }

    /// Colonna con l'URL del player: esiste solo per i film (anime e serie hanno gli episodi).
    pub fn streaming_column(self) -> &'static str {
        match self {
            Self::Film => "m.streaming_link",
            _ => "NULL::varchar",
        }
    }

    /// (tabella dei generi, tabella di collegamento, colonna del contenuto, colonna del genere)
    pub fn genre_tables(self) -> (&'static str, &'static str, &'static str, &'static str) {
        match self {
            Self::Film => (r#""Film_generefilm""#, r#""Film_film_genere""#, "film_id", "generefilm_id"),
            Self::Anime => (r#""Anime_genereanime""#, r#""Anime_anime_genere""#, "anime_id", "genereanime_id"),
            Self::SerieTv => (r#""SerieTV_genereserietv""#, r#""SerieTV_serietv_genere""#, "serietv_id", "genereserietv_id"),
        }
    }

    /// (tabella degli screenshot, colonna del contenuto)
    pub fn images_table(self) -> (&'static str, &'static str) {
        match self {
            Self::Film => (r#""Film_immagini""#, "film_id"),
            Self::Anime => (r#""Anime_immagini""#, "anime_id"),
            Self::SerieTv => (r#""SerieTV_immagini""#, "serietv_id"),
        }
    }

    /// (tabella dei preferiti, colonna del contenuto); la colonna del profilo è `profilo_id`
    pub fn favorites_table(self) -> (&'static str, &'static str) {
        match self {
            Self::Film => (r#""Film_film_preferito""#, "film_id"),
            Self::Anime => (r#""Anime_anime_preferito""#, "anime_id"),
            Self::SerieTv => (r#""SerieTV_serietv_preferito""#, "serietv_id"),
        }
    }

    /// (tabella "guarda dopo", colonna del contenuto)
    pub fn watch_later_table(self) -> (&'static str, &'static str) {
        match self {
            Self::Film => (r#""Film_film_guarda_dopo""#, "film_id"),
            Self::Anime => (r#""Anime_anime_guarda_dopo""#, "anime_id"),
            Self::SerieTv => (r#""SerieTV_serietv_guarda_dopo""#, "serietv_id"),
        }
    }

    /// (tabella delle segnalazioni di problemi, colonna del contenuto)
    pub fn reports_table(self) -> (&'static str, &'static str) {
        match self {
            Self::Film => (r#""Film_segnalazionefilm""#, "film_id"),
            Self::Anime => (r#""Anime_segnalazioneanime""#, "anime_id"),
            Self::SerieTv => (r#""SerieTV_segnalazioneserietv""#, "serietv_id"),
        }
    }

    /// (app_label, model) in `django_content_type`, per i riferimenti generici
    /// (es. "continua a guardare") al titolo e ai suoi episodi.
    pub fn content_types(self) -> (( &'static str, &'static str), Option<(&'static str, &'static str)>) {
        match self {
            Self::Film => (("Film", "film"), None),
            Self::Anime => (("Anime", "anime"), Some(("Anime", "episodi"))),
            Self::SerieTv => (("SerieTV", "serietv"), Some(("SerieTV", "episodi"))),
        }
    }

    pub const ALL: [Kind; 3] = [Kind::Film, Kind::Anime, Kind::SerieTv];

    pub fn comments_table(self) -> &'static str {
        match self {
            Self::Film => r#""Film_commento""#,
            Self::Anime => r#""Anime_commentoanime""#,
            Self::SerieTv => r#""SerieTV_commentoserietv""#,
        }
    }

    pub fn season_tables(self) -> Option<SeasonTables> {
        match self {
            Self::Film => None,
            Self::Anime => Some(SeasonTables {
                seasons: r#""Anime_stagioni""#,
                season_fk: "anime_id",
                episodes: r#""Anime_episodi""#,
            }),
            Self::SerieTv => Some(SeasonTables {
                seasons: r#""SerieTV_stagioni""#,
                season_fk: "serie_tv_id",
                episodes: r#""SerieTV_episodi""#,
            }),
        }
    }

    /// URL della pagina di un genere, identico a Django (gli anime non hanno la barra finale).
    pub fn genre_url(self, genre: &str) -> String {
        let name = genre.replace(' ', "%20");
        match self {
            Self::Film => format!("/film/genere/{name}/"),
            Self::SerieTv => format!("/serietv/genere/{name}/"),
            Self::Anime => format!("/anime/genere/{name}"),
        }
    }

    pub fn absolute_url(self, slug: &str) -> String {
        format!("/{}/{}/", self.path(), slug)
    }
}
