export interface AnimeApiResponse {
  count: number;
  next: string | null;
  previous: string | null;
  results: AnimeResult[];
}

export interface AnimeResult {
  id: number;
  genere: AnimeGenre[];
  absolute_url: string;
  animestagioni: AnimeSeason[];
  is_favorite: boolean;
  is_completed: boolean;
  immagini_screenshot: AnimeScreenshot[];
  commenti: AnimeComment[];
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

export interface AnimeSeason {
  id: number;
  stagione: AnimeEpisode[];
  stagione_speciali?: AnimeSpecialEpisode[];
  numero_stagione: number;
}

export interface AnimeEpisode {
  id: number;
  streaming_link: AnimeStreamingLink[];
  link_episodelc: string;
  is_completed: boolean;
  numero_episodio: number;
  nome_episodio: string;
  thumbnail?: string;
}

/** Vedi `StreamingLink`: `provider` c'è solo per i link aggiuntivi */
export interface AnimeStreamingLink {
  link_embedded: string;
  provider?: string;
}

export interface AnimeSpecialEpisode {
  id: number;
  nome_episodio: string;
  streaming_link: AnimeStreamingLink[];
  link_episodelc: string;
  titolo?: string;
  thumbnail?: string;
}

export interface AnimeScreenshot {
  id: number;
  immagini: string;
}

export interface AnimeComment {
  id: number;
  utente: AnimeUser;
  commento: string;
  data_commento: string;
  media: number;
}

export interface CommentBackground {
  id: number;
  immagine_animata: string;
}

export interface AnimeUser {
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

export type AnimeStats = {
  dubbed_count: number;
  subbed_count: number;
};