export interface SerieTVApiResponse {
  count: number;
  next: string | null;
  previous: string | null;
  results: SerieResult[];
}

export interface SerieResult {
  id: number;
  genere: AnimeGenre[];
  absolute_url: string;
  seriestagioni: SerieSeason[];
  is_favorite: boolean;
  is_completed: boolean;
  immagini_screenshot: SerieScreenshot[];
  commenti: SerieComment[];
  id_meilisearch: string;
  titolo: string;
  descrizione: string;
  immagine_poster: string;
  qualità_video	: string;
  età_consigliata: string;
  immagine_background: string;
  logo: string | null;
  lingua: string;
  voto: number;
  creato_in_data: string;
  aggiornato_in_data: string;
  slug: string;
  data_uscita: string;
  visualizzazioni: number;
  durata: string;
  trailer: string;
  bozza: boolean;
}

export interface AnimeGenre {
  id: number;
  absolute_url: string;
  genere: string;
}

export interface SerieSeason {
  id: number;
  stagione: SerieEpisode[];
  numero_stagione: number;
}

export interface SerieEpisode {
  id: number;
  streaming_link: SerieStreamingLink[];
  link_episodelc: string;
  is_completed: boolean;
  numero_episodio: number;
  nome_episodio: string;
}

/** Vedi `StreamingLink`: `provider` c'è solo per i link aggiuntivi */
export interface SerieStreamingLink {
  link_embedded: string;
  provider?: string;
}

export interface SerieScreenshot {
  id: number;
  immagini: string;
}

export interface SerieComment {
  id: number;
  utente: User;
  commento: string;
  data_commento: string;
  media: number;
}

export interface CommentBackground {
  id: number;
  immagine_animata: string;
}

export interface User {
  user: string;
  immagine_profilo: string;
  background_image: string;
  immagine_mini_profilo: string;
  is_online?: boolean;
  biografia?: string;
  colore_tema?: string;
  bordo_profilo: string;
  background_image_free?: string | null;
  commento_immagine?: CommentBackground;
  /** Badge in vetrina (`famiglia:livello` o speciale). */
  badge?: string | null;
}


export interface SearchResultGenere {
  generi: string[];
  url_generi: string[];
}

export interface SearchResultItemData {
  url: string; // This will be the absolute_url
  titolo: string;
  descrizione: string;
  lingua: string;
  voto: number;
  genere: SearchResultGenere;
  qualità_video: string;
  età_consigliata: string;
  immagine_poster: string;
}

export interface SearchResponse {
  data: SearchResultItemData[] | string;
}