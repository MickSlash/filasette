import type { DetailEpisode, DetailMedia, DetailMediaKind, DetailSeason } from "./types";
import { normalizeTrailer } from "~/utils/trailer";
import type { StreamingLink } from "~/types/streaming";

// Campi comuni alle risposte dell'API per anime, film e serie TV
interface RawMedia {
  id: number;
  titolo: string;
  descrizione: string;
  immagine_poster: string;
  immagine_background?: string | null;
  logo?: string | null;
  voto?: number | null;
  data_uscita?: string | null;
  lingua?: string | null;
  qualità_video?: string | null;
  età_consigliata?: string | null;
  durata?: string | null;
  genere: { genere: string }[];
  trailer?: string | null;
  immagini_screenshot: { id: number; immagini: string }[];
  absolute_url: string;
  link_episodelc?: string | null;
  /** Link .m3u8 dalle API Rust (pubblici) */
  streaming_link?: StreamingLink[];
  is_completed?: boolean;
}

interface RawEpisode {
  id: number;
  numero_episodio?: number;
  nome_episodio: string;
  titolo?: string;
  link_episodelc?: string;
  streaming_link?: StreamingLink[];
  thumbnail?: string;
  is_completed?: boolean;
}

interface RawSeason {
  id: number;
  numero_stagione: number;
  stagione: RawEpisode[];
  stagione_speciali?: RawEpisode[];
}

const clean = (value?: string | null) => {
  const text = value?.trim();
  return text ? text : null;
};

/** Pagina del player interno: "/anime/kill-la-kill/" → "/guarda/anime/kill-la-kill" */
export function watchPath(absoluteUrl: string) {
  return `/guarda${absoluteUrl.replace(/\/+$/, "")}`;
}

const hasVideo = (links?: StreamingLink[]) => Boolean(links?.some((l) => l.link_embedded));

export function toDetailMedia(raw: RawMedia, kind: DetailMediaKind): DetailMedia {
  return {
    kind,
    id: raw.id,
    title: raw.titolo,
    description: raw.descrizione ?? "",
    poster: raw.immagine_poster,
    backdrop: clean(raw.immagine_background),
    logo: clean(raw.logo),
    rating: typeof raw.voto === "number" && raw.voto > 0 ? raw.voto : null,
    year: clean(raw.data_uscita),
    language: clean(raw.lingua),
    quality: clean(raw.qualità_video),
    ageRating: clean(raw.età_consigliata),
    duration: clean(raw.durata),
    genres: (raw.genere ?? []).map((g) => g.genere).filter(Boolean),
    trailer: normalizeTrailer(raw.trailer),
    screenshots: raw.immagini_screenshot ?? [],
    absoluteUrl: raw.absolute_url,
    filmLink: kind !== "film" ? null : hasVideo(raw.streaming_link) ? watchPath(raw.absolute_url) : clean(raw.link_episodelc),
    completed: Boolean(raw.is_completed),
  };
}

function toEpisode(raw: RawEpisode, watchBase?: string, special = false): DetailEpisode {
  return {
    id: raw.id,
    number: typeof raw.numero_episodio === "number" ? raw.numero_episodio : null,
    title: raw.nome_episodio || raw.titolo || "Episodio",
    link: (watchBase && hasVideo(raw.streaming_link) ? `${watchBase}?e=${raw.id}` : clean(raw.link_episodelc)) ?? undefined,
    thumbnail: clean(raw.thumbnail) ?? undefined,
    completed: Boolean(raw.is_completed),
    special,
  };
}

/**
 * Stagioni ordinate; la stagione 0 e gli episodi `stagione_speciali` confluiscono
 * in un'unica scheda "Speciali" in fondo.
 */
export function toDetailSeasons(rawSeasons: RawSeason[] = [], absoluteUrl?: string): DetailSeason[] {
  const watchBase = absoluteUrl ? watchPath(absoluteUrl) : undefined;
  const sorted = [...rawSeasons].sort((a, b) => a.numero_stagione - b.numero_stagione);
  const regular: DetailSeason[] = sorted
    .filter((season) => season.numero_stagione !== 0)
    .map((season) => ({
      key: `s${season.id}`,
      label: `Stagione ${season.numero_stagione}`,
      number: season.numero_stagione,
      isSpecial: false,
      episodes: [...(season.stagione ?? [])]
        .sort((a, b) => (a.numero_episodio ?? 0) - (b.numero_episodio ?? 0))
        .map((episode) => toEpisode(episode, watchBase)),
    }));

  const specials = [
    ...sorted.filter((season) => season.numero_stagione === 0).flatMap((season) => season.stagione ?? []).map((episode) => toEpisode(episode, watchBase)),
    ...sorted.flatMap((season) => season.stagione_speciali ?? []).map((episode) => toEpisode(episode, watchBase, true)),
  ];

  if (specials.length > 0) {
    regular.push({ key: "speciali", label: "Speciali", number: null, isSpecial: true, episodes: specials });
  }
  return regular;
}
