import { json, type LoaderFunctionArgs } from "@remix-run/node";
import { apiFetch } from "~/utils/lcApi.server";

// Dati per l'anteprima delle card al passaggio del mouse: dalla scheda completa del titolo
// (con episodi e commenti) si tengono solo i pochi campi che servono. Cache in memoria di 10 minuti.

export type CardPreviewData = {
  id: number;
  kind: "film" | "anime" | "serietv";
  title: string;
  href: string;
  watchHref: string;
  backdrop: string | null;
  description: string | null;
  genres: string[];
  year: string | null;
  rating: number | null;
  /** Durata per i film, stagioni per anime e serie */
  extra: string | null;
};

const TTL_MS = 10 * 60 * 1000;
const MAX_ENTRIES = 600;
const cache = new Map<string, { at: number; data: CardPreviewData }>();

type Raw = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

function toPreview(kind: CardPreviewData["kind"], slug: string, raw: Raw): CardPreviewData {
  const genres = Array.isArray(raw.genere)
    ? raw.genere.map((g) => (typeof g === "string" ? g : str((g as Raw)?.genere))).filter((g): g is string => Boolean(g))
    : [];
  const seasons = (kind === "anime" ? raw.animestagioni : kind === "serietv" ? raw.seriestagioni : null) as Raw[] | null;
  const regular = Array.isArray(seasons) ? seasons.filter((s) => Number(s.numero_stagione) > 0).length : 0;
  const description = str(raw.descrizione);
  return {
    id: Number(raw.id),
    kind,
    title: str(raw.titolo) ?? "",
    href: `/${kind}/${slug}`,
    watchHref: `/guarda/${kind}/${slug}`,
    backdrop: str(raw.immagine_background) ?? str(raw.immagine_poster),
    description: description && description.length > 260 ? `${description.slice(0, 257).trimEnd()}…` : description,
    genres: genres.slice(0, 4),
    year: str(raw.data_uscita),
    rating: typeof raw.voto === "number" && raw.voto > 0 ? raw.voto : null,
    extra: kind === "film" ? str(raw.durata) : regular ? `${regular} ${regular === 1 ? "stagione" : "stagioni"}` : null,
  };
}

/** GET ?href=/anime/slug → CardPreviewData */
export async function loader({ request }: LoaderFunctionArgs) {
  const href = new URL(request.url).searchParams.get("href") ?? "";
  const match = href.match(/^\/(film|anime|serietv)\/([A-Za-z0-9_-]+)\/?$/);
  if (!match) return json({ error: "Titolo non valido" }, { status: 400 });
  const kind = match[1] as CardPreviewData["kind"];
  const slug = match[2];
  const key = `${kind}/${slug}`;
  const headers = { "Cache-Control": "private, max-age=600" };

  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return json(hit.data, { headers });

  try {
    const res = await apiFetch(`${kind}/${slug}/`, { signal: request.signal, timeoutMs: 8000 });
    if (!res.ok) return json({ error: "Non disponibile" }, { status: res.status === 404 ? 404 : 502 });
    const data = toPreview(kind, slug, (await res.json()) as Raw);
    if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value as string);
    cache.set(key, { at: Date.now(), data });
    return json(data, { headers });
  } catch {
    return json({ error: "Non disponibile" }, { status: 502 });
  }
}
