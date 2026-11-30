export type DetailMediaKind = "anime" | "film" | "serietv";

export interface DetailEpisode {
  id: number;
  number: number | null;
  title: string;
  link?: string;
  thumbnail?: string;
  completed: boolean;
  /** Speciale degli anime (`stagione_speciali`): per il "visto" è un contenuto diverso dagli episodi */
  special?: boolean;
}

export interface DetailSeason {
  key: string;
  label: string;
  /** Numero della stagione, null per gli speciali */
  number: number | null;
  isSpecial: boolean;
  episodes: DetailEpisode[];
}

export interface DetailScreenshot {
  id: number;
  immagini: string;
}

/** Dati comuni ad anime, film e serie TV, normalizzati dalle route */
export interface DetailMedia {
  kind: DetailMediaKind;
  id: number;
  title: string;
  description: string;
  poster: string;
  backdrop?: string | null;
  logo?: string | null;
  rating?: number | null;
  year?: string | null;
  language?: string | null;
  quality?: string | null;
  ageRating?: string | null;
  duration?: string | null;
  genres: string[];
  trailer?: string | null;
  screenshots: DetailScreenshot[];
  absoluteUrl: string;
  /** Link di riproduzione del film (solo film) */
  filmLink?: string | null;
  /** Visto per intero dall'utente: il film, o tutti gli episodi */
  completed: boolean;
}

export interface SimilarTitle {
  id: number;
  kind: DetailMediaKind;
  slug: string;
  title: string;
  poster: string;
  rating: number | null;
  year: string | null;
  genres: string[];
}

export interface PrimaryAction {
  href: string;
  label: string;
  detail?: string;
}

export const CATALOG_PATH: Record<DetailMediaKind, string> = {
  anime: "/anime",
  film: "/film",
  serietv: "/serietv",
};

export const GENRE_TYPE: Record<DetailMediaKind, string> = {
  anime: "Anime",
  film: "Film",
  serietv: "SerieTV",
};
