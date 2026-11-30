import { useCallback, useEffect, useRef, useState } from "react";
import { useFetcher } from "@remix-run/react";
import { MotionConfig } from "framer-motion";
import { Loader2, SearchX } from "lucide-react";
import clsx from "clsx";
import { tvGenres, animeGenres, movieGenres } from "~/utils/list_genres";
import type { SerieTVApiResponse } from "~/types/serietv";
import type { FilmApiResponse } from "~/types/film";
import type { AnimeApiResponse, AnimeStats } from "~/types/anime";
import CatalogCard, { CatalogCardSkeleton, type CatalogItem } from "~/components/catalog/CatalogCard";
import CatalogFilters, { EMPTY_FILTERS, type CatalogFilterState } from "~/components/catalog/CatalogFilters";

type MediaType = "anime" | "film" | "serietv";
type CatalogResponse = SerieTVApiResponse | FilmApiResponse | AnimeApiResponse;

const LABELS: Record<MediaType, { title: string; empty: string }> = {
  anime: { title: "Tutti gli anime", empty: "Nessun anime trovato" },
  film: { title: "Tutti i film", empty: "Nessun film trovato" },
  serietv: { title: "Tutte le serie TV", empty: "Nessuna serie TV trovata" },
};

const GENRES: Record<MediaType, string[]> = {
  anime: animeGenres,
  film: movieGenres,
  serietv: tvGenres,
};

const API_URL: Record<MediaType, string> = {
  anime: "/api/anime_list",
  film: "/api/film_list",
  serietv: "/api/serietv_list",
};

/** Numero di pagina dal campo `next` dell'API (URL assoluto o relativo). */
function extractPageParam(url: string | null): number | null {
  if (!url) return null;
  try {
    const page = new URL(url, "http://localhost/").searchParams.get("page");
    return page ? Number(page) : null;
  } catch {
    return null;
  }
}

function buildParams(filters: CatalogFilterState, search: string) {
  const params = new URLSearchParams();
  if (search) params.set("q", search);
  (Object.entries(filters) as [keyof CatalogFilterState, string][]).forEach(([key, value]) => {
    if (value) params.set(key, value);
  });
  return params;
}

interface MediaContentProps {
  initialData: CatalogResponse;
  type: MediaType;
  initialParams: {
    search: string;
    generi: string;
    voto: string;
    order_by: string;
    lingua?: string;
  };
  stats?: AnimeStats | null;
}

export function MediaContent({ initialData, initialParams, type, stats }: MediaContentProps) {
  const filterFetcher = useFetcher<CatalogResponse>();
  const scrollFetcher = useFetcher<CatalogResponse>();
  const search = initialParams.search;

  const currentData = filterFetcher.data || initialData;
  const count = currentData.count ?? 0;

  const [items, setItems] = useState<CatalogItem[]>(currentData.results || []);
  const [nextPage, setNextPage] = useState<number | null>(() => extractPageParam(currentData.next ?? null));
  const [hasMore, setHasMore] = useState<boolean>(Boolean(currentData.next));
  const [filters, setFilters] = useState<CatalogFilterState>({
    generi: initialParams.generi || "",
    voto: initialParams.voto || "",
    order_by: initialParams.order_by || "",
    lingua: initialParams.lingua || "",
  });

  const topRef = useRef<HTMLDivElement | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const inFlightPageRef = useRef<number | null>(null);

  const isLoadingMore = scrollFetcher.state !== "idle";
  const isFilterLoading = filterFetcher.state !== "idle";

  // Nuovi risultati dai filtri (o dal loader, se cambia la pagina)
  useEffect(() => {
    const data = filterFetcher.data || initialData;
    setItems(data.results || []);
    setNextPage(extractPageParam(data.next ?? null));
    setHasMore(Boolean(data.next));
    inFlightPageRef.current = null;
  }, [filterFetcher.data, initialData]);

  // Pagine successive dello scroll infinito
  useEffect(() => {
    if (scrollFetcher.state !== "idle" || !scrollFetcher.data) return;
    const data = scrollFetcher.data;
    inFlightPageRef.current = null;

    setItems((prev) => {
      const incoming = data.results || [];
      // L'API può ripetere un titolo tra due pagine se l'ordinamento non è univoco
      const seen = new Set(prev.map((item) => item.id));
      const unique = incoming.filter((item) => !seen.has(item.id));
      return unique.length ? [...prev, ...unique] : prev;
    });
    setNextPage(extractPageParam(data.next ?? null));
    setHasMore(Boolean(data.next));
  }, [scrollFetcher.state, scrollFetcher.data]);

  const loadMore = useCallback(() => {
    if (!hasMore || isLoadingMore || isFilterLoading || !nextPage) return;
    if (inFlightPageRef.current === nextPage) return;

    const params = buildParams(filters, search);
    params.set("page", String(nextPage));
    inFlightPageRef.current = nextPage;
    scrollFetcher.load(`${API_URL[type]}?${params.toString()}`);
  }, [hasMore, isLoadingMore, isFilterLoading, nextPage, filters, search, scrollFetcher, type]);

  useEffect(() => {
    const node = sentinelRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) loadMore();
      },
      { rootMargin: "800px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [loadMore]);

  // Ogni modifica ai filtri si applica subito: URL aggiornato e lista ricaricata
  const applyFilters = (next: CatalogFilterState) => {
    setFilters(next);
    const params = buildParams(next, search);
    const query = params.toString();
    window.history.replaceState(window.history.state, "", query ? `${window.location.pathname}?${query}` : window.location.pathname);
    filterFetcher.load(`${API_URL[type]}?${query}`);

    // Se la barra è fissata in alto, riporta l'inizio dei risultati in vista
    const top = topRef.current;
    if (top && top.getBoundingClientRect().top < 0) {
      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.scrollTo({ top: top.getBoundingClientRect().top + window.scrollY - 80, behavior: reduceMotion ? "auto" : "smooth" });
    }
  };

  const { title, empty } = LABELS[type];

  return (
    <MotionConfig reducedMotion="user">
      <div className="mx-auto w-full max-w-page flex-1 px-5 pb-24 pt-4 sm:px-8 lg:px-12">
        <header ref={topRef} className="mb-4 flex scroll-mt-24 flex-wrap items-baseline justify-between gap-3">
          <h2 className="font-display text-xl font-semibold tracking-[-0.02em] text-white sm:text-2xl">{title}</h2>
          <p className="flex items-center gap-2 text-sm tabular-nums text-white/45" aria-live="polite">
            <span>
              <span className="font-medium text-white/80">{count}</span> titoli
              {search ? ` per "${search}"` : ""}
            </span>
            {isFilterLoading && (
              <span className="inline-flex items-center gap-1.5 text-white/45">
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> Aggiornamento…
              </span>
            )}
          </p>
        </header>

        {/* Barra dei filtri: resta in vista sotto la navbar su desktop */}
        <div className="z-30 -mx-5 mb-10 border-y border-line bg-ink/85 px-5 py-3 backdrop-blur-xl backdrop-saturate-150 sm:-mx-8 sm:px-8 md:sticky md:top-16 lg:-mx-12 lg:px-12">
          <CatalogFilters type={type} filters={filters} genres={GENRES[type]} stats={stats} onChange={applyFilters} />
        </div>

        {items.length > 0 && (
          <ul
            aria-busy={isFilterLoading}
            className={clsx(
              "grid grid-cols-2 gap-x-4 gap-y-9 transition-opacity duration-300 sm:grid-cols-3 sm:gap-x-6 md:grid-cols-4 lg:grid-cols-5 2xl:grid-cols-6",
              isFilterLoading && "pointer-events-none opacity-40",
            )}
          >
            {items.map((item, index) => (
              <li key={item.id}>
                <CatalogCard type={type} item={item} index={index} />
              </li>
            ))}
            {isLoadingMore &&
              Array.from({ length: 6 }, (_, i) => (
                <li key={`skeleton-${i}`}>
                  <CatalogCardSkeleton />
                </li>
              ))}
          </ul>
        )}

        <div ref={sentinelRef} className="h-1 w-full" aria-hidden />

        {!hasMore && !isLoadingMore && items.length > 0 && (
          <p className="mt-12 text-center text-sm text-white/40">Hai visto tutti i {count} titoli.</p>
        )}

        {items.length === 0 && !isFilterLoading && (
          <div className="flex animate-detail-fade-up flex-col items-center justify-center rounded-2xl border border-line bg-ink-2 px-6 py-20 text-center motion-reduce:animate-none">
            <span className="mb-5 inline-flex h-14 w-14 items-center justify-center rounded-xl border border-line text-white/50">
              <SearchX className="h-7 w-7" aria-hidden />
            </span>
            <h2 className="font-display text-xl font-semibold tracking-[-0.02em] text-white">{empty}</h2>
            <p className="mt-1.5 text-sm text-white/55">Prova a togliere qualche filtro o a sceglierne altri.</p>
            <button
              type="button"
              onClick={() => applyFilters(EMPTY_FILTERS)}
              className="mt-6 inline-flex h-11 items-center rounded-xl bg-white px-6 text-sm font-semibold text-ink transition-colors hover:bg-white/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 focus-visible:ring-offset-2 focus-visible:ring-offset-ink"
            >
              Azzera i filtri
            </button>
          </div>
        )}
      </div>
    </MotionConfig>
  );
}
