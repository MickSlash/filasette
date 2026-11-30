// "Visti": tipi e funzioni condivise da /api/watched, dallo store e dai componenti.

export type WatchedKind = "film" | "anime" | "serietv";

/** Elenco dei titoli visti per intero e dei preferiti (indirizzi come "/anime/slug"), dal più recente. */
export type WatchedLists = { authenticated: boolean; visti: string[]; preferiti: string[]; error?: boolean };

/** Cosa segnare: un film o un titolo intero (per slug), oppure un solo episodio o speciale. */
export type MarkRequest =
  | { tipo: WatchedKind; slug: string; visto: boolean }
  | { tipo: "anime" | "serietv"; episodio: number; speciale?: boolean; visto: boolean };

export type MarkResult = {
  ok: boolean;
  visto: boolean;
  /** Il titolo ora è visto per intero (film, o tutti gli episodi) */
  titoloVisto: boolean;
  url: string | null;
  /** Episodi (o film) toccati */
  contenuti: number;
  error?: string;
};

/** "/anime/kill-la-kill/?e=3" → "/anime/kill-la-kill": la forma usata per confrontare i titoli */
export function normalizeHref(href: string) {
  return href.replace(/[?#].*$/, "").replace(/\/+$/, "");
}

/** Tipo e slug da un indirizzo di scheda ("/film/slug"), null per gli altri indirizzi */
export function titleFromHref(href: string): { kind: WatchedKind; slug: string } | null {
  const match = normalizeHref(href).match(/^\/(film|anime|serietv)\/([^/]+)$/);
  return match ? { kind: match[1] as WatchedKind, slug: match[2] } : null;
}
