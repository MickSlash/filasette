export interface FilmApiResponse {
  count: number;
  next: string | null;
  previous: string | null;
  results: FilmResult[];
}

export interface FilmResult {
  id: number;
  genere: FilmGenre[];
  absolute_url: string;
  is_favorite: boolean;
  is_completed: boolean;
  immagini_screenshot: FilmScreenshot[];
  link_episodelc: string;
  commenti: FilmComment[];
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

export interface FilmGenre {
  id: number;
  absolute_url: string;
  genere: string;
}

export interface FilmScreenshot {
  id: number;
  immagini: string;
}

export interface FilmComment {
  id: number;
  utente: FilmUser;
  commento: string;
  data_commento: string;
  media: number;
}

export interface CommentBackground {
  id: number;
  immagine_animata: string;
}

export interface FilmUser {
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