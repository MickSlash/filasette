import { LC_API } from "~/utils/lcApi.server";
import { normalizeTrailer } from "~/utils/trailer";
import type { HomeCardItem, HomeComment, HomeFeaturedItem, HomeKind } from "~/components/home/types";

// L'API del catalogo restituisce oggetti completi (stagioni, episodi, link di streaming,
// commenti): qui li riduciamo ai soli campi usati dalla homepage prima di mandarli al browser.

const CDN = LC_API; // API Rust (API_URL)
const TIMEOUT_MS = 8000;

type Raw = Record<string, unknown>;

const str = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);
const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null);

/** Tipo del contenuto ricavato dall'URL assoluto ("/anime/slug/" → "anime"). */
function kindOf(raw: Raw, fallback?: HomeKind): HomeKind | null {
  const url = str(raw.absolute_url) ?? "";
  const match = url.match(/^\/(anime|film|serietv)\//);
  return (match?.[1] as HomeKind | undefined) ?? fallback ?? null;
}

function toCard(raw: Raw, fallbackKind?: HomeKind): HomeCardItem | null {
  const kind = kindOf(raw, fallbackKind);
  const slug = str(raw.slug);
  const title = str(raw.titolo);
  const poster = str(raw.immagine_poster);
  if (!kind || !slug || !title || !poster || raw.bozza === true) return null;
  return {
    id: Number(raw.id),
    kind,
    href: `/${kind}/${slug}`,
    title,
    poster,
    rating: num(raw.voto),
    year: str(raw.data_uscita),
    // Nelle card la bandiera serve solo agli anime (doppiato/sottotitolato); la Hero la mostra per tutti
    language: kind === "anime" ? str(raw.lingua) : null,
  };
}

function toFeatured(raw: Raw): HomeFeaturedItem | null {
  const card = toCard(raw);
  if (!card) return null;
  const description = str(raw.descrizione) ?? "";
  return {
    ...card,
    language: str(raw.lingua),
    backdrop: str(raw.immagine_background),
    logo: str(raw.logo),
    quality: str(raw["qualità_video"]),
    ageRating: str(raw["età_consigliata"]),
    duration: str(raw.durata),
    genres: Array.isArray(raw.genere)
      ? (raw.genere as Raw[]).map((g) => str(g?.genere)).filter((g): g is string => Boolean(g)).slice(0, 3)
      : [],
    // La descrizione viene mostrata su 2-3 righe: inutile spedirla intera
    description: description.length > 320 ? `${description.slice(0, 317).trimEnd()}…` : description,
    trailer: normalizeTrailer(raw.trailer),
  };
}

function toComment(raw: Raw): HomeComment | null {
  const user = (raw.utente ?? {}) as Raw;
  const name = str(user.user);
  const text = str(raw.commento);
  if (!name || !text) return null;
  const animated = user.commento_immagine;
  return {
    id: Number(raw.id),
    user: name,
    avatar: str(user.immagine_profilo),
    border: str(user.bordo_profilo),
    badge: str(user.badge),
    animatedBackground: animated && typeof animated === "object" ? str((animated as Raw).immagine_animata) : null,
    text,
    mediaTitle: str(raw.media) ?? "",
    kind: str(raw.content_type),
    date: str(raw.data_commento),
  };
}

/** GET JSON con timeout: in caso di errore restituisce null invece di far fallire la pagina. */
async function fetchJson(path: string): Promise<Raw | null> {
  try {
    const response = await fetch(`${CDN}${path}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      console.error(`Homepage: ${path} ha risposto ${response.status}`);
      return null;
    }
    return (await response.json()) as Raw;
  } catch (error) {
    console.error(`Homepage: errore su ${path}`, error);
    return null;
  }
}

// Le risposte dell'API cambiano di rado: una breve cache in memoria evita di rifare
// le stesse 6 richieste (lente quando la CDN non le ha in cache) a ogni visita.
const CACHE_TTL_MS = 5 * 60 * 1000;
const memory = new Map<string, { at: number; value: Promise<unknown[]> }>();

function cached<T>(key: string, load: () => Promise<T[]>): Promise<T[]> {
  const hit = memory.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.value as Promise<T[]>;
  const value = load().then((list) => {
    // Una risposta vuota di solito è un errore: non la teniamo in cache
    if (!list.length) memory.delete(key);
    return list;
  });
  memory.set(key, { at: Date.now(), value });
  return value;
}

const results = (data: Raw | null) => (Array.isArray(data?.results) ? (data!.results as Raw[]) : []);

export function getFeatured(filterBy: "visualizzazioni" | "creato_in_data", items: number) {
  const path = `/media_filter/?filter_by=${filterBy}&items=${items}`;
  return cached(path, async () =>
    results(await fetchJson(path)).map(toFeatured).filter((item): item is HomeFeaturedItem => Boolean(item)),
  );
}

export function getRow(kind: HomeKind, query: string, limit = 12) {
  const path = `/${kind}/?${query}`;
  return cached(`${path}#${limit}`, async () =>
    results(await fetchJson(path))
      .map((raw) => toCard(raw, kind))
      .filter((item): item is HomeCardItem => Boolean(item))
      .slice(0, limit),
  );
}

export function getLatestComments(limit = 16) {
  return cached(`/latest_comments/#${limit}`, async () => {
    const data = await fetchJson("/latest_comments/");
    const list = Array.isArray(data?.latest_comments) ? (data!.latest_comments as Raw[]) : [];
    return list.map(toComment).filter((item): item is HomeComment => Boolean(item)).slice(0, limit);
  });
}

/** Card di "Continua a guardare" (dalle API: GET /api/continua/) */
export type ContinueItem = {
  tipo: HomeKind;
  titolo: string;
  url: string;
  href: string;
  immagine: string | null;
  poster: string | null;
  etichetta: string | null;
  nome_episodio: string | null;
  prossimo: boolean;
  progresso: { tempo: number; durata: number; percentuale: number };
};

/** Titoli lasciati a metà dall'utente; lista vuota se non ha fatto l'accesso o se l'API non risponde. */
export async function getContinueWatching(token: string | null): Promise<ContinueItem[]> {
  if (!token) return [];
  try {
    const res = await fetch(`${CDN}/continua/`, {
      headers: { Accept: "application/json", Authorization: `Token ${token}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { elementi?: ContinueItem[] };
    return data.elementi ?? [];
  } catch {
    return [];
  }
}
