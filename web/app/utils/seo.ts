import { SITE_NAME } from "~/utils/brand";
import type { MetaDescriptor } from "@remix-run/node";

const DESCRIPTION_CHARS = 160;

type Match = { id: string; data: unknown };

/** Indirizzo pubblico del sito, dal loader di root (vuoto se non disponibile). */
export function siteUrlFrom(matches: Match[]): string {
  const root = matches.find((m) => m.id === "root")?.data as { siteUrl?: string } | undefined;
  return root?.siteUrl ?? "";
}

/** Testo semplice per le descrizioni: niente HTML, spazi singoli, tagliato a fine parola. */
export function plainDescription(text: string | null | undefined, max = DESCRIPTION_CHARS): string {
  const clean = (text ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  return `${cut.slice(0, cut.lastIndexOf(" ") > 80 ? cut.lastIndexOf(" ") : cut.length)}…`;
}

const absolute = (siteUrl: string, url: string | null | undefined) => {
  if (!url) return undefined;
  if (/^https?:\/\//.test(url)) return url;
  return siteUrl ? `${siteUrl}${url.startsWith("/") ? "" : "/"}${url}` : undefined;
};

/** Immagine per i social quando la pagina non ne ha una sua (icona del sito installabile) */
const DEFAULT_IMAGE = "/icons/icon-512.png";

type PageMetaInput = {
  matches: Match[];
  /** Titolo completo, già con il nome del sito */
  title: string;
  description: string;
  /** Percorso canonico, es. "/anime" (senza filtri: i risultati filtrati non sono pagine a sé) */
  path: string;
  image?: string | null;
  /** Dati strutturati schema.org in più (es. WebSite nella home) */
  structured?: Record<string, unknown>[];
};

/**
 * Meta di una pagina generica (home, elenchi): titolo, descrizione, link canonico e anteprime per
 * i social. Le schede dei titoli usano `titleMeta`.
 */
export function pageMeta({ matches, title, description, path, image, structured = [] }: PageMetaInput): MetaDescriptor[] {
  const siteUrl = siteUrlFrom(matches);
  const url = absolute(siteUrl, path);
  const picture = absolute(siteUrl, image || DEFAULT_IMAGE);
  const text = plainDescription(description);
  return [
    { title },
    { name: "description", content: text },
    ...(url ? [{ tagName: "link", rel: "canonical", href: url }, { property: "og:url", content: url }] : []),
    { property: "og:site_name", content: SITE_NAME },
    { property: "og:locale", content: "it_IT" },
    { property: "og:type", content: "website" },
    { property: "og:title", content: title },
    { property: "og:description", content: text },
    ...(picture ? [{ property: "og:image", content: picture }, { name: "twitter:image", content: picture }] : []),
    { name: "twitter:card", content: image ? "summary_large_image" : "summary" },
    { name: "twitter:title", content: title },
    { name: "twitter:description", content: text },
    ...structured.map((data) => ({ "script:ld+json": data })),
  ];
}

/** Percorso canonico di un elenco: dalla pagina 2 in poi il numero di pagina resta, i filtri no. */
export function listPath(base: string, search: string) {
  const page = Number(new URLSearchParams(search).get("page"));
  return Number.isInteger(page) && page > 1 ? `${base}?page=${page}` : base;
}

/** Pagina N dell'elenco nel titolo (" – Pagina 2"), vuoto per la prima */
export function pageSuffix(search: string) {
  const page = Number(new URLSearchParams(search).get("page"));
  return Number.isInteger(page) && page > 1 ? ` – Pagina ${page}` : "";
}

/** Dati strutturati del sito (home): nome, indirizzo e logo per Google */
export function siteStructuredData(matches: Match[]): Record<string, unknown>[] {
  const siteUrl = siteUrlFrom(matches);
  if (!siteUrl) return [];
  return [
    { "@context": "https://schema.org", "@type": "WebSite", name: SITE_NAME, url: `${siteUrl}/`, inLanguage: "it" },
    { "@context": "https://schema.org", "@type": "Organization", name: SITE_NAME, url: `${siteUrl}/`, logo: `${siteUrl}${DEFAULT_IMAGE}` },
  ];
}

type TitleMetaInput = {
  matches: Match[];
  kind: "anime" | "film" | "serietv";
  title: string;
  description: string | null | undefined;
  /** Percorso della scheda, es. "/anime/slug" */
  path: string;
  poster?: string | null;
  backdrop?: string | null;
  year?: string | null;
  rating?: number | null;
  genres?: string[];
};

const KIND_LABEL = { anime: "Anime", film: "Film", serietv: "Serie TV" } as const;

/**
 * Meta di una scheda: titolo, descrizione, link canonico, anteprime per i social (OpenGraph e
 * Twitter) e dati strutturati schema.org (Movie / TVSeries) per i motori di ricerca.
 */
export function titleMeta({ matches, kind, title, description, path, poster, backdrop, year, rating, genres = [] }: TitleMetaInput): MetaDescriptor[] {
  const siteUrl = siteUrlFrom(matches);
  const text = plainDescription(description) || `Scheda di ${title} su ${SITE_NAME}.`;
  const url = absolute(siteUrl, path.endsWith("/") ? path : `${path}/`);
  // Per l'anteprima social l'immagine orizzontale rende meglio, la locandina va bene per Google
  const image = absolute(siteUrl, backdrop || poster);
  const label = KIND_LABEL[kind];

  const structured: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": kind === "film" ? "Movie" : "TVSeries",
    name: title,
    description: text,
    url,
    image: absolute(siteUrl, poster || backdrop),
    genre: genres.length ? genres : undefined,
    datePublished: year || undefined,
    inLanguage: "it",
  };
  if (rating && rating > 0) structured.aggregateRating = { "@type": "AggregateRating", ratingValue: rating, bestRating: 10, worstRating: 0, ratingCount: 1 };

  return [
    { title: `${title} | ${label} | ${SITE_NAME}` },
    { name: "description", content: text },
    ...(url ? [{ tagName: "link", rel: "canonical", href: url }, { property: "og:url", content: url }] : []),
    { property: "og:site_name", content: SITE_NAME },
    { property: "og:locale", content: "it_IT" },
    { property: "og:type", content: kind === "film" ? "video.movie" : "video.tv_show" },
    { property: "og:title", content: `${title} · ${label}` },
    { property: "og:description", content: text },
    ...(image ? [{ property: "og:image", content: image }, { property: "og:image:alt", content: title }, { name: "twitter:image", content: image }] : []),
    { name: "twitter:card", content: image ? "summary_large_image" : "summary" },
    { name: "twitter:title", content: `${title} · ${label}` },
    { name: "twitter:description", content: text },
    { "script:ld+json": structured },
  ];
}
