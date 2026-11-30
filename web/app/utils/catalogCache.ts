import { LC_API } from "~/utils/lcApi.server";
// Catalogo completo (anime + film + serie TV) per la sitemap, tenuto in memoria sul server.

const CDN = LC_API; // API Rust (API_URL)
const KINDS = ["anime", "film", "serietv"] as const;
const CACHE_DURATION = 1000 * 60 * 60; // 1 ora
const CONCURRENCY = 6;
const TIMEOUT_MS = 15000;

/** Solo i campi che servono, per tenere leggera la copia in memoria */
export interface CatalogItem {
  id: number;
  titolo: string;
  slug: string;
  absolute_url: string;
  genere: { genere: string }[];
  immagine_poster: string | null;
  immagine_background: string | null;
  voto: number | null;
  data_uscita: string | null;
  lingua: string | null;
  /** Inizio della trama */
  descrizione: string;
  /** Ultima modifica (per la sitemap) */
  aggiornato: string | null;
}

/** Caratteri di trama tenuti in memoria per titolo */
const PLOT_CHARS = 300;

type Raw = Record<string, any>;

function slim(raw: Raw, kind: (typeof KINDS)[number]): CatalogItem | null {
  if (!raw?.titolo || !raw?.slug || raw.bozza === true) return null;
  return {
    id: raw.id,
    titolo: raw.titolo,
    slug: raw.slug,
    absolute_url: raw.absolute_url || `/${kind}/${raw.slug}/`,
    genere: Array.isArray(raw.genere) ? raw.genere.filter((g: Raw) => g?.genere).map((g: Raw) => ({ genere: g.genere })) : [],
    immagine_poster: raw.immagine_poster || null,
    immagine_background: raw.immagine_background || null,
    voto: typeof raw.voto === "number" ? raw.voto : null,
    data_uscita: raw.data_uscita || null,
    lingua: raw.lingua || null,
    aggiornato: raw.aggiornato_in_data || null,
    descrizione: typeof raw.descrizione === "string" ? raw.descrizione.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, PLOT_CHARS) : "",
  };
}

async function getPage(kind: string, page: number, attempt = 1): Promise<{ count: number; results: Raw[] }> {
  try {
    const response = await fetch(`${CDN}/${kind}/?page=${page}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`Catalogo ${kind} pagina ${page}: ${response.status}`);
    return await response.json();
  } catch (error) {
    // Un secondo tentativo: la CDN a volte risponde lenta alla prima richiesta non in cache
    if (attempt < 2) return getPage(kind, page, attempt + 1);
    throw error;
  }
}

/** Tutte le pagine di un tipo: la prima dice quante sono, le altre vengono scaricate in parallelo. */
async function loadKind(kind: (typeof KINDS)[number]): Promise<CatalogItem[]> {
  const first = await getPage(kind, 1);
  const pages = Math.ceil(first.count / Math.max(first.results.length, 1));
  const rest = Array.from({ length: Math.max(pages - 1, 0) }, (_, i) => i + 2);
  const results: Raw[] = [...first.results];
  for (let i = 0; i < rest.length; i += CONCURRENCY) {
    // Una pagina che non risponde non deve far perdere tutto il resto del catalogo
    const batch = await Promise.allSettled(rest.slice(i, i + CONCURRENCY).map((page) => getPage(kind, page)));
    batch.forEach((outcome) => {
      if (outcome.status === "fulfilled") results.push(...outcome.value.results);
      else console.warn("Catalogo: pagina saltata", outcome.reason);
    });
  }
  return results.map((raw) => slim(raw, kind)).filter((item): item is CatalogItem => Boolean(item));
}

async function loadCatalog(): Promise<CatalogItem[]> {
  const started = Date.now();
  const outcomes = await Promise.allSettled(KINDS.map(loadKind));
  const lists = outcomes.map((outcome) => (outcome.status === "fulfilled" ? outcome.value : []));
  if (lists.every((list) => !list.length)) throw new Error("Catalogo non disponibile");
  // L'ordinamento non univoco dell'API può ripetere titoli tra le pagine
  const seen = new Set<string>();
  const items = lists.flat().filter((item) => {
    const key = item.absolute_url;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  console.log(`✅ Catalogo caricato: ${items.length} titoli in ${Date.now() - started} ms`);
  return items;
}

let catalogCache: CatalogItem[] | null = null;
let lastFetchTime = 0;
let pending: Promise<CatalogItem[]> | null = null;

function refresh() {
  pending ??= loadCatalog()
    .then((items) => {
      catalogCache = items;
      lastFetchTime = Date.now();
      return items;
    })
    .finally(() => {
      pending = null;
    });
  return pending;
}

/**
 * Catalogo completo. Dopo la scadenza continua a restituire quello vecchio mentre lo
 * aggiorna in background, così nessun utente aspetta il ricaricamento.
 */
export async function getFullCatalog(): Promise<CatalogItem[]> {
  if (catalogCache) {
    if (Date.now() - lastFetchTime > CACHE_DURATION) {
      refresh().catch((error) => console.error("Aggiornamento del catalogo fallito:", error));
    }
    return catalogCache;
  }
  return refresh();
}

/**
 * Forza il refresh della cache (chiamalo quando aggiungi nuovi articoli)
 */
export function invalidateCatalogCache() {
  console.log("🗑️ Cache catalogo invalidata");
  catalogCache = null;
  lastFetchTime = 0;
}
