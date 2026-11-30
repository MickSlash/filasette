import { useEffect } from "react";
import { create } from "zustand";
import { normalizeHref, type WatchedLists } from "~/utils/watched";

// Titoli visti per intero e preferiti di chi ha fatto l'accesso: un'unica richiesta per tutte le
// locandine della pagina, ripetuta al massimo una volta al minuto (il player segna da solo
// gli episodi finiti, quindi l'elenco cambia anche senza i pulsanti).

const FRESH_MS = 60_000;

interface WatchedState {
  watched: Set<string>;
  favorites: string[];
  status: "idle" | "loading" | "ready";
  loadedAt: number;
  load: (force?: boolean) => Promise<void>;
  setTitle: (href: string, watched: boolean) => void;
}

let inFlight: Promise<void> | null = null;

export const useWatchedStore = create<WatchedState>()((set, get) => ({
  watched: new Set(),
  favorites: [],
  status: "idle",
  loadedAt: 0,
  load: (force = false) => {
    if (inFlight) return inFlight;
    if (!force && get().status === "ready" && Date.now() - get().loadedAt < FRESH_MS) return Promise.resolve();
    set((s) => ({ status: s.status === "ready" ? "ready" : "loading" }));
    inFlight = fetch("/api/watched")
      .then((res) => (res.ok ? (res.json() as Promise<WatchedLists>) : null))
      .then((data) => {
        if (data && !data.error) set({ watched: new Set(data.visti), favorites: data.preferiti, status: "ready", loadedAt: Date.now() });
        else set((s) => ({ status: s.status === "ready" ? "ready" : "idle" }));
      })
      .catch(() => set((s) => ({ status: s.status === "ready" ? "ready" : "idle" })))
      .finally(() => {
        inFlight = null;
      });
    return inFlight;
  },
  setTitle: (href, watched) =>
    set((s) => {
      const key = normalizeHref(href);
      if (s.watched.has(key) === watched) return s;
      const next = new Set(s.watched);
      if (watched) next.add(key);
      else next.delete(key);
      return { watched: next };
    }),
}));

/** Il titolo è visto per intero? Con `enabled` (utente con l'accesso) carica l'elenco se serve. */
export function useTitleWatched(href: string, enabled: boolean) {
  const key = normalizeHref(href);
  const watched = useWatchedStore((s) => enabled && s.watched.has(key));
  const load = useWatchedStore((s) => s.load);
  useEffect(() => {
    if (enabled) load();
  }, [enabled, load]);
  return watched;
}
