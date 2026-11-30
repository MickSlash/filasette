import { LC_API } from "~/utils/lcApi.server";
import type { DetailMediaKind, SimilarTitle } from "~/components/detail/types";

export type { SimilarTitle };

interface CatalogItem {
  id: number;
  slug: string;
  titolo: string;
  immagine_poster: string;
  voto?: number | null;
  data_uscita?: string | null;
  bozza?: boolean;
  genere?: { genere: string }[];
}

const CDN_BASE = LC_API; // API Rust (API_URL)
const MAX_RESULTS = 12;
const TTL_MS = 30 * 60 * 1000;
const EMPTY_TTL_MS = 2 * 60 * 1000;
const MAX_ENTRIES = 400;
const TIMEOUT_MS = 8000;

// Cache in memoria: l'API del catalogo è lenta (3-4 s) e restituisce oggetti molto pesanti
const cache = new Map<string, { expires: number; promise: Promise<SimilarTitle[]> }>();

function remember(key: string, promise: Promise<SimilarTitle[]>) {
  if (cache.size >= MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  const entry = { expires: Date.now() + TTL_MS, promise };
  cache.set(key, entry);
  // Un risultato vuoto (es. API in errore) scade prima, così si riprova presto
  promise.then((items) => {
    if (items.length === 0) entry.expires = Date.now() + EMPTY_TTL_MS;
  });
}

async function fetchSimilar(kind: DetailMediaKind, mediaId: number, genres: string[]): Promise<SimilarTitle[]> {
  const url = new URL(`${CDN_BASE}/${kind}/`);
  url.searchParams.set("generi", genres.join(","));

  const response = await fetch(url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) return [];

  const data = (await response.json()) as { results?: CatalogItem[] };
  const wanted = new Set(genres);

  return (data.results ?? [])
    .filter((item) => item && item.id !== mediaId && !item.bozza && item.slug && item.immagine_poster)
    .map((item) => {
      const itemGenres = (item.genere ?? []).map((g) => g.genere);
      return {
        overlap: itemGenres.filter((g) => wanted.has(g)).length,
        title: {
          id: item.id,
          kind,
          slug: item.slug,
          title: item.titolo,
          poster: item.immagine_poster,
          rating: typeof item.voto === "number" && item.voto > 0 ? item.voto : null,
          year: item.data_uscita?.trim() || null,
          genres: itemGenres.slice(0, 3),
        } satisfies SimilarTitle,
      };
    })
    // Prima i titoli con più generi in comune, a parità il voto più alto
    .sort((a, b) => b.overlap - a.overlap || (b.title.rating ?? 0) - (a.title.rating ?? 0))
    .slice(0, MAX_RESULTS)
    .map((entry) => entry.title);
}

/**
 * Titoli dello stesso tipo con generi in comune, presi dal catalogo esistente.
 * Non lancia mai: in caso di errore restituisce un elenco vuoto.
 */
export function getSimilarTitles(kind: DetailMediaKind, mediaId: number, genres: string[]): Promise<SimilarTitle[]> {
  const mainGenres = genres.filter(Boolean).slice(0, 3);
  if (mainGenres.length === 0) return Promise.resolve([]);

  const key = `${kind}:${mediaId}:${mainGenres.join("|")}`;
  const cached = cache.get(key);
  if (cached && cached.expires > Date.now()) return cached.promise;

  const promise = fetchSimilar(kind, mediaId, mainGenres).catch((error) => {
    console.error("Errore titoli simili:", error);
    return [] as SimilarTitle[];
  });
  remember(key, promise);
  return promise;
}
