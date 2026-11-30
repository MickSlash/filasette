import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { useNavigate } from "@remix-run/react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, Clock, CornerDownLeft, Loader2, Search, Star, TrendingUp, X } from "lucide-react";
import clsx from "clsx";
import { KIND_LABEL, type HomeKind } from "~/components/home/types";
import { fallbackToOriginal, thumb, thumbSrcSet } from "~/utils/img";

const RECENT_KEY = "recentSearches";
const MIN_CHARS = 3;

/** Risultato di /api/search (stesso formato del vecchio /live_search/) */
interface SearchResult {
  id: string;
  url: string;
  titolo?: string;
  voto?: number;
  lingua?: string;
  immagine_poster?: string;
  genere?: { generi?: string[] };
}

/** Titolo popolare da /api/search-popular */
interface PopularItem {
  id: number;
  kind: HomeKind;
  href: string;
  title: string;
  image: string | null;
  rating: number | null;
  year: string | null;
  genres: string[];
}

type Filter = "tutti" | HomeKind;
const FILTERS: { key: Filter; label: string }[] = [
  { key: "tutti", label: "Tutti" },
  { key: "film", label: "Film" },
  { key: "anime", label: "Anime" },
  { key: "serietv", label: "Serie TV" },
];

/** Voce navigabile con la tastiera: un titolo da aprire o una ricerca recente da ripetere. */
type Row =
  | { type: "title"; key: string; href: string; title: string; image: string | null; kind: HomeKind | null; meta: string; rating: number | null; wide?: boolean }
  | { type: "recent"; key: string; term: string };

const kindFromUrl = (url: string): HomeKind | null => (url.match(/^\/(anime|film|serietv)\//)?.[1] as HomeKind | undefined) ?? null;

function readRecent(): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(saved) ? saved.filter((item) => typeof item === "string").slice(0, 5) : [];
  } catch {
    return [];
  }
}

function writeRecent(list: string[]) {
  try {
    if (list.length) localStorage.setItem(RECENT_KEY, JSON.stringify(list));
    else localStorage.removeItem(RECENT_KEY);
  } catch {
    // archiviazione non disponibile: le ricerche recenti valgono solo per questa sessione
  }
}

/** Evidenzia nel titolo le parti che corrispondono alla ricerca. */
function Highlight({ text, query }: { text: string; query: string }) {
  if (query.length < MIN_CHARS) return <>{text}</>;
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const parts = text.split(new RegExp(`(${escaped})`, "ig"));
  return (
    <>
      {parts.map((part, i) =>
        part.toLowerCase() === query.toLowerCase() ? (
          <mark key={i} className="rounded-sm bg-white/15 px-0.5 text-white">
            {part}
          </mark>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        ),
      )}
    </>
  );
}

interface SearchOverlayProps {
  isOpen: boolean;
  onClose: () => void;
  token?: string;
}

/**
 * Ricerca in stile "palette dei comandi": campo in alto, filtri per tipo, risultati in righe
 * navigabili con le frecce (Invio apre). Senza testo mostra ricerche recenti e titoli popolari.
 */
export default function SearchOverlay({ isOpen, onClose }: SearchOverlayProps) {
  const navigate = useNavigate();
  const [term, setTerm] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState("");
  const [filter, setFilter] = useState<Filter>("tutti");
  const [active, setActive] = useState(0);
  const [recent, setRecent] = useState<string[]>([]);
  const [popular, setPopular] = useState<PopularItem[] | null>(null);
  const [popularFailed, setPopularFailed] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const debounce = useRef<ReturnType<typeof setTimeout>>();
  const requestId = useRef(0);

  // Apertura: focus nel campo, pagina sotto bloccata, Esc chiude, Tab resta nel pannello.
  // I popolari si caricano solo la prima volta che la ricerca viene aperta.
  useEffect(() => {
    if (!isOpen) {
      clearTimeout(debounce.current);
      requestId.current += 1;
      setTerm("");
      setResults([]);
      setSearched("");
      setLoading(false);
      setFilter("tutti");
      setActive(0);
      return;
    }
    setRecent(readRecent());
    if (!popular && !popularFailed) {
      fetch("/api/search-popular")
        .then((response) => (response.ok ? response.json() : Promise.reject()))
        .then((data) => setPopular(Array.isArray(data.items) ? data.items : []))
        .catch(() => setPopularFailed(true));
    }
    const focusTimer = window.setTimeout(() => inputRef.current?.focus(), 40);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key !== "Tab" || !panelRef.current) return;
      const items = Array.from(panelRef.current.querySelectorAll<HTMLElement>("button:not([disabled]), input"));
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKey);
    };
    // popular/popularFailed: solo per evitare richieste doppie, non devono riaprire l'effetto
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, onClose]);

  useEffect(() => () => clearTimeout(debounce.current), []);

  const search = useCallback(async (value: string) => {
    const query = value.trim();
    if (query.length < MIN_CHARS) {
      setResults([]);
      setSearched("");
      setLoading(false);
      return;
    }
    // Solo l'ultima richiesta aggiorna i risultati (una lenta non sovrascrive una più recente)
    const id = ++requestId.current;
    setLoading(true);
    try {
      const response = await fetch(`/api/search?q=${encodeURIComponent(query)}`);
      const data = await response.json();
      if (id !== requestId.current) return;
      // Senza risultati l'API restituisce un messaggio di testo invece di una lista
      setResults(Array.isArray(data.data) ? data.data : []);
      setActive(0);
    } catch {
      if (id === requestId.current) setResults([]);
    } finally {
      if (id === requestId.current) {
        setSearched(query);
        setLoading(false);
      }
    }
  }, []);

  const onChange = (event: ChangeEvent<HTMLInputElement>) => {
    const value = event.target.value;
    setTerm(value);
    clearTimeout(debounce.current);
    debounce.current = setTimeout(() => search(value), 250);
  };

  const query = term.trim();
  const showResults = query.length >= MIN_CHARS;

  // Conteggi per tipo e risultati filtrati
  const counts = useMemo(() => {
    const c: Record<Filter, number> = { tutti: results.length, film: 0, anime: 0, serietv: 0 };
    for (const r of results) {
      const kind = kindFromUrl(r.url);
      if (kind) c[kind] += 1;
    }
    return c;
  }, [results]);

  const rows: Row[] = useMemo(() => {
    if (showResults) {
      return results
        .filter((r) => filter === "tutti" || kindFromUrl(r.url) === filter)
        .map((r) => {
          const kind = kindFromUrl(r.url);
          return {
            type: "title" as const,
            key: r.id,
            href: r.url,
            title: r.titolo ?? "Senza titolo",
            image: r.immagine_poster ?? null,
            kind,
            meta: [kind ? KIND_LABEL[kind] : null, ...(r.genere?.generi?.slice(0, 2) ?? [])].filter(Boolean).join(" · "),
            rating: typeof r.voto === "number" && r.voto > 0 ? r.voto : null,
          };
        });
    }
    const recentRows: Row[] = recent.map((t) => ({ type: "recent", key: `r-${t}`, term: t }));
    const popularRows: Row[] = (popular ?? []).map((p) => ({
      type: "title",
      key: `p-${p.id}`,
      href: p.href,
      title: p.title,
      image: p.image,
      kind: p.kind,
      meta: [KIND_LABEL[p.kind], p.year, ...p.genres.slice(0, 2)].filter(Boolean).join(" · "),
      rating: p.rating,
      wide: true,
    }));
    return [...recentRows, ...popularRows];
  }, [showResults, results, filter, recent, popular]);

  useEffect(() => setActive(0), [filter, showResults]);

  // La riga attiva resta in vista mentre ci si muove con le frecce
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const saveRecent = (value: string) => {
    if (value.length < MIN_CHARS) return;
    const next = [value, ...recent.filter((item) => item.toLowerCase() !== value.toLowerCase())].slice(0, 5);
    setRecent(next);
    writeRecent(next);
  };

  const choose = (row: Row | undefined) => {
    if (!row) return;
    if (row.type === "recent") {
      setTerm(row.term);
      search(row.term);
      inputRef.current?.focus();
      return;
    }
    if (showResults) saveRecent(query);
    onClose();
    navigate(row.href);
  };

  const onInputKey = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((i) => Math.min(rows.length - 1, i + 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (showResults && (loading || searched !== query)) {
        // Invio prima che arrivino i risultati: cerca subito
        clearTimeout(debounce.current);
        search(term);
      } else {
        choose(rows[active]);
      }
    } else if (event.key === "Tab" && showResults && !event.shiftKey && results.length) {
      // Tab cambia filtro (Tutti → Film → Anime → Serie TV)
      event.preventDefault();
      setFilter((f) => FILTERS[(FILTERS.findIndex((x) => x.key === f) + 1) % FILTERS.length].key);
    }
  };

  const activeId = rows[active] ? `search-row-${active}` : undefined;
  const firstPopular = rows.findIndex((r) => r.type === "title");

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="fixed inset-0 z-[10000] bg-black/70 backdrop-blur-sm sm:px-4 sm:pt-[10vh]"
          onClick={onClose}
        >
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-label="Cerca"
            initial={{ opacity: 0, y: -8, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.985 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="mx-auto flex h-full w-full max-w-[760px] flex-col overflow-hidden bg-ink-2 shadow-[0_40px_120px_-30px_rgba(0,0,0,1)] sm:h-auto sm:max-h-[min(78vh,720px)] sm:rounded-2xl sm:border sm:border-line"
            onClick={(event) => event.stopPropagation()}
          >
            {/* Campo di ricerca */}
            <div className="flex h-16 shrink-0 items-center gap-3 border-b border-line px-4 sm:px-5">
              {loading ? <Loader2 className="h-5 w-5 shrink-0 animate-spin text-white/50" aria-hidden /> : <Search className="h-5 w-5 shrink-0 text-white/50" aria-hidden />}
              <input
                ref={inputRef}
                type="search"
                role="combobox"
                aria-expanded={rows.length > 0}
                aria-controls="search-rows"
                aria-activedescendant={activeId}
                aria-autocomplete="list"
                value={term}
                onChange={onChange}
                onKeyDown={onInputKey}
                placeholder="Cerca anime, film e serie TV…"
                aria-label="Cerca anime, film e serie TV"
                autoComplete="off"
                enterKeyHint="search"
                className="min-w-0 flex-1 bg-transparent text-[17px] text-white outline-none placeholder:text-white/35 sm:text-lg [&::-webkit-search-cancel-button]:hidden"
              />
              {term ? (
                <button
                  type="button"
                  onClick={() => {
                    setTerm("");
                    setResults([]);
                    setSearched("");
                    inputRef.current?.focus();
                  }}
                  className="inline-flex h-8 shrink-0 items-center rounded-lg px-2.5 text-[13px] font-medium text-white/55 hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
                >
                  Cancella
                </button>
              ) : null}
              <button
                type="button"
                onClick={onClose}
                aria-label="Chiudi la ricerca"
                className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2 text-white/55 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
              >
                <kbd className="hidden rounded border border-white/10 px-1.5 py-px font-sans text-[11px] sm:inline">Esc</kbd>
                <X className="h-5 w-5 sm:hidden" aria-hidden />
              </button>
            </div>

            {/* Filtri per tipo (solo con i risultati) */}
            {showResults && results.length > 0 && (
              <div role="tablist" aria-label="Filtra per tipo" className="flex shrink-0 gap-1 overflow-x-auto border-b border-line px-3 py-2 no-scrollbar">
                {FILTERS.map(({ key, label }) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={filter === key}
                    disabled={key !== "tutti" && counts[key] === 0}
                    onClick={() => {
                      setFilter(key);
                      inputRef.current?.focus();
                    }}
                    className={clsx(
                      "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium transition-colors disabled:opacity-35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80",
                      filter === key ? "bg-white text-ink" : "text-white/60 hover:bg-white/[0.06] hover:text-white",
                    )}
                  >
                    {label}
                    <span className={clsx("tabular-nums", filter === key ? "text-ink/50" : "text-white/35")}>{counts[key]}</span>
                  </button>
                ))}
              </div>
            )}

            {/* Righe */}
            <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto p-2 no-scrollbar" aria-live="polite">
              {showResults && loading && !results.length ? (
                <ul aria-hidden className="space-y-1">
                  {Array.from({ length: 6 }, (_, i) => (
                    <li key={i} className="flex items-center gap-3 rounded-xl p-2">
                      <span className="h-[60px] w-10 animate-pulse rounded-md bg-white/[0.05]" />
                      <span className="flex-1 space-y-2">
                        <span className="block h-3.5 w-1/2 animate-pulse rounded bg-white/[0.06]" />
                        <span className="block h-3 w-1/3 animate-pulse rounded bg-white/[0.04]" />
                      </span>
                    </li>
                  ))}
                </ul>
              ) : showResults && !loading && searched && !rows.length ? (
                <div className="flex flex-col items-center px-6 py-16 text-center">
                  <span className="inline-flex h-12 w-12 items-center justify-center rounded-xl border border-line text-white/40">
                    <Search className="h-5 w-5" aria-hidden />
                  </span>
                  <p className="mt-4 font-display text-lg font-semibold tracking-[-0.02em] text-white">Nessun risultato per “{searched}”</p>
                  <p className="mt-1 text-sm text-white/50">Controlla l'ortografia o prova con il titolo originale.</p>
                </div>
              ) : (
                <div id="search-rows" role="listbox" aria-label={showResults ? "Risultati" : "Suggerimenti"}>
                  {!showResults && query.length > 0 && <p className="px-3 pb-2 pt-1 text-[13px] text-white/45">Scrivi almeno {MIN_CHARS} caratteri per cercare.</p>}
                  {showResults && rows.length > 0 && (
                    <p className="px-3 pb-1.5 pt-1 text-[11px] font-semibold uppercase tracking-eyebrow text-white/35">
                      {rows.length} {rows.length === 1 ? "risultato" : "risultati"}
                    </p>
                  )}
                  {rows.map((row, i) => (
                    <Fragment key={row.key}>
                      {/* Intestazioni dei gruppi quando non si sta cercando */}
                      {!showResults && i === 0 && row.type === "recent" && (
                        <div className="flex items-center justify-between px-3 pb-1.5 pt-1">
                          <p className="text-[11px] font-semibold uppercase tracking-eyebrow text-white/35">Ricerche recenti</p>
                          <button
                            type="button"
                            onClick={() => {
                              setRecent([]);
                              writeRecent([]);
                            }}
                            className="rounded text-[12px] text-white/40 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
                          >
                            Cancella
                          </button>
                        </div>
                      )}
                      {!showResults && i === firstPopular && (
                        <p className={clsx("flex items-center gap-1.5 px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-eyebrow text-white/35", i > 0 ? "mt-3 pt-3" : "pt-1")}>
                          <TrendingUp className="h-3.5 w-3.5" aria-hidden />
                          Popolari ora
                        </p>
                      )}
                      <div
                        id={`search-row-${i}`}
                        data-index={i}
                        role="option"
                        aria-selected={i === active}
                        onMouseMove={() => i !== active && setActive(i)}
                        onClick={() => choose(row)}
                        className={clsx("flex cursor-pointer items-center gap-3 rounded-xl px-2 py-2 transition-colors", i === active ? "bg-white/[0.07]" : "hover:bg-white/[0.04]")}
                      >
                        {row.type === "recent" ? (
                          <>
                            <span className="inline-flex h-9 w-10 shrink-0 items-center justify-center text-white/35">
                              <Clock className="h-4 w-4" aria-hidden />
                            </span>
                            <span className="min-w-0 flex-1 truncate text-[15px] text-white/80">{row.term}</span>
                          </>
                        ) : (
                          <>
                            <span className={clsx("shrink-0 overflow-hidden rounded-md bg-ink-3 ring-1 ring-line", row.wide ? "aspect-video w-[88px]" : "h-[60px] w-10")}>
                              {row.image && <img src={thumb(row.image, row.wide ? 240 : 160)} onError={fallbackToOriginal(row.image)} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[15px] font-medium text-white">
                                <Highlight text={row.title} query={showResults ? query : ""} />
                              </span>
                              <span className="mt-0.5 block truncate text-[12.5px] text-white/45">{row.meta}</span>
                            </span>
                            {row.rating !== null && (
                              <span className="inline-flex shrink-0 items-center gap-1 text-[13px] font-medium tabular-nums text-white/70">
                                <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" aria-hidden />
                                {row.rating.toFixed(1)}
                              </span>
                            )}
                          </>
                        )}
                        <span className={clsx("ml-1 hidden shrink-0 text-white/40 sm:inline-flex", i === active ? "opacity-100" : "opacity-0")} aria-hidden>
                          {row.type === "recent" ? <ArrowRight className="h-4 w-4" /> : <CornerDownLeft className="h-4 w-4" />}
                        </span>
                      </div>
                    </Fragment>
                  ))}
                  {!showResults && popularFailed && <p className="px-3 py-4 text-sm text-white/45">Non è stato possibile caricare i titoli popolari.</p>}
                  {!showResults && !popular && !popularFailed && (
                    <ul aria-hidden className="mt-2 space-y-1">
                      {Array.from({ length: 4 }, (_, i) => (
                        <li key={i} className="flex items-center gap-3 rounded-xl p-2">
                          <span className="aspect-video w-[88px] animate-pulse rounded-md bg-white/[0.05]" />
                          <span className="h-3.5 w-1/3 animate-pulse rounded bg-white/[0.06]" />
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>

            {/* Scorciatoie */}
            <div className="hidden shrink-0 items-center gap-4 border-t border-line px-4 py-2.5 text-[12px] text-white/35 sm:flex">
              <span className="inline-flex items-center gap-1.5">
                <Kbd>↑</Kbd>
                <Kbd>↓</Kbd> per muoverti
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Kbd>Invio</Kbd> per aprire
              </span>
              {showResults && results.length > 0 && (
                <span className="inline-flex items-center gap-1.5">
                  <Kbd>Tab</Kbd> cambia tipo
                </span>
              )}
              <span className="ml-auto inline-flex items-center gap-1.5">
                <Kbd>Ctrl</Kbd>
                <Kbd>K</Kbd> da qualsiasi pagina
              </span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="rounded border border-white/10 px-1.5 py-px font-sans text-[11px] text-white/50">{children}</kbd>;
}
