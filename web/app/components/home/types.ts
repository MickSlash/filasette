export type HomeKind = "anime" | "film" | "serietv";

export const KIND_LABEL: Record<HomeKind, string> = {
  anime: "Anime",
  film: "Film",
  serietv: "Serie TV",
};

/** Dati minimi per una card con locandina */
export interface HomeCardItem {
  id: number;
  kind: HomeKind;
  href: string;
  title: string;
  poster: string;
  rating: number | null;
  year: string | null;
  language: string | null;
}

/** Titolo in evidenza (intestazione e ultimi arrivi): include sfondo, logo e trailer */
export interface HomeFeaturedItem extends HomeCardItem {
  backdrop: string | null;
  logo: string | null;
  quality: string | null;
  ageRating: string | null;
  duration: string | null;
  genres: string[];
  description: string;
  trailer: string | null;
}

/** Commento pubblico: solo i campi mostrati (niente token o id dei dispositivi) */
export interface HomeComment {
  id: number;
  user: string;
  avatar: string | null;
  border: string | null;
  animatedBackground: string | null;
  badge: string | null;
  text: string;
  mediaTitle: string;
  kind: string | null;
  date: string | null;
}
