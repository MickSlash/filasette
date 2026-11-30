import type { NewBadge } from "~/components/badges/badges";
export interface ProfileTheme {
    id: number;
    name: string;
    color: string;
    secondaryColor: string;
}

// I tipi dell'abbonamento Premium (piani, stato PayPal) sono in ~/types/premium.

export type User = {
  id: number;
  user: string;
  email: string;
  amici: User[];
  is_online: boolean;
  /** Premium attivo (abbonamento ACTIVE o periodo già pagato non ancora finito), da `/my_profile/` */
  premium?: boolean;
  immagine_profilo: string;
  background_image: string;
  immagine_mini_profilo: string;
  biografia?: string;
  commento_immagine?: number | CommentoImmagine;
  colore_tema: string;
  bordo_profilo?: string;
  csrf_token?: string;
  /** Utente dello staff: accesso all'area admin */
  is_staff?: boolean;
  /** Badge ottenuti e non ancora visti */
  badge_nuovi?: NewBadge[];
};

export interface VideoResults {
  id: number;
  immagine_animata: string;
}

export interface VideoCommentList {
  count: number;
  next: string | null;
  previous: string | null;
  results: VideoResults[] | [];
}

export interface Genere {
  absolute_url: string
  genere: string
}

export interface MediaBase {
  id: number;
  titolo: string;
  voto: number;
  descrizione: string;
  immagine_poster: string;
  genere: Genere[];
  absolute_url: string;
}

export interface Film extends MediaBase {};
export interface SerieTV extends MediaBase {};
export interface Anime extends MediaBase {};

export interface Suggestion extends MediaBase {
  type: 'film' | 'serietv' | 'anime';
}

export interface MediaListBase {
  film: Film[] | [];
  serietv: SerieTV[] | [];
  anime: Anime[] | [];
}

export interface Preferiti extends MediaListBase {};
export interface Visti extends MediaListBase {};
export interface DaGuardare extends MediaListBase {};

export interface Consigliati {
  suggestions: Suggestion[] | [];
  cached: boolean;
}

export interface ProfileData {
  profilo: User;
  preferiti: Preferiti
  visti: Visti
  da_guardare: DaGuardare
  consigliati: Consigliati
}

export interface Notifications {
  notifications: NotificationProps[];
  count: number;
}

export interface NotificationProps {
  id: string;
  message: string;
  data: string;
  visto: boolean;
  url_link?: string;
  url_immagine?: string;
}


export interface LatestComment {
  id: number;
  utente: User;
  commento: string;
  data_commento: string;
  media: number;
  content_type: string;
}



export interface CommentoImmagine {
  id: number
  immagine_animata: string
}


export interface PosterProps {
  poster_urls: string[];
}