import { apiUrl } from "~/utils/lcApi.server";
import { listPath, pageMeta, pageSuffix } from "~/utils/seo";
import { keepCatalogList } from "~/utils/catalogList";
import { defer, type LoaderFunctionArgs, type MetaFunction } from "@remix-run/node";
import { Await, useLoaderData } from "@remix-run/react";
import type { AnimeApiResponse, AnimeResult, AnimeStats } from "~/types/anime";
import { Suspense } from "react";
import SkeletonGrid from "~/components/SkeletonCard";
import VerticalCarousel from "~/components/Hero";
import { PosterProps } from "~/types/types";
import VerticalSkeleton from "~/components/VerticalSkeleton";
import { MediaContent } from "~/components/MediaContent";

// --- TIPI ---

export const shouldRevalidate = keepCatalogList;

export const meta: MetaFunction = ({ matches, location }) =>
  pageMeta({
    matches,
    title: `Anime in streaming in italiano, doppiati e sottotitolati${pageSuffix(location.search)} | Filasette`,
    description: "Guarda anime in streaming in italiano: doppiati e sottotitolati, serie storiche e nuove stagioni. Filtra per genere, voto e lingua su Filasette.",
    path: listPath("/anime", location.search),
  });

// --- LOADER (BACKEND) NEW CODE ---

export async function loader({ request }: LoaderFunctionArgs) {
  const url = new URL(request.url);
  const search = url.searchParams.get("q")?.trim() ?? "";
  const pageParam = url.searchParams.get("page");
  const currentPage = pageParam ? Math.max(Number(pageParam) || 1, 1) : 1;

  // Parametri filtri
  const generi = url.searchParams.get("generi") || "";
  const voto = url.searchParams.get("voto") || "";
  const order_by = url.searchParams.get("order_by") || "";
  const lingua = url.searchParams.get("lingua") || "";

  // Endpoint ENV o Default
  const listEndpoint =
    process.env.ANIME_LIST_ENDPOINT || apiUrl("anime/");
  const posterEndpoint =
    process.env.ANIME_POSTER_ENDPOINT ||
    apiUrl("media_poster/?media_type=anime");
  const statsEndpoint =
    process.env.ANIME_STATS_ENDPOINT || apiUrl("anime_stats/");

  // Function Lista Anime API Fetch
  const loadAnime = async (): Promise<AnimeApiResponse> => {
    let listUrl: URL;
    try {
      listUrl = new URL(listEndpoint);
    } catch {
      throw new Error("Endpoint error"); // Gestione semplificata per brevità
    }


    // Costruzione Query String API
    listUrl.searchParams.set("page", currentPage.toString());
    if (search) listUrl.searchParams.set("search", search);
    if (generi) listUrl.searchParams.set("generi", generi);
    if (voto) listUrl.searchParams.set("voto", voto);
    if (order_by) listUrl.searchParams.set("order_by", order_by);
    if (lingua) listUrl.searchParams.set("lingua", lingua);

    const response = await fetch(listUrl, {
      headers: { Accept: "application/json" },
    });

    if (!response.ok) {
      throw new Error("Errore API");
    }

    return response.json();
  };

  // Function Carousel Posters API Fetch
  const loadCarouselPosters = async (): Promise<string[]> => {
    let posterUrl: URL;
    try {
      posterUrl = new URL(posterEndpoint);
    } catch {
      throw new Error("Errore Endpoint Poster");
    }

    const response = await fetch(posterUrl, {
      headers: { Accept: "application/json" },
    });

    if (!response.ok) {
      throw new Error("Errore API");
    }

    const data: PosterProps = await response.json();

    return data.poster_urls || [];
  };

  // Function Stats API Fetch
  const loadStats = async (): Promise<AnimeStats | null> => {
    let statsUrl: URL;
    try {
      statsUrl = new URL(statsEndpoint);
    } catch {
      throw new Error("Errore Endpoint Stats");
    }

    const response = await fetch(statsUrl, {
      headers: { Accept: "application/json" },
    });

    if (!response.ok) {
      throw new Error("Errore API");
    }

    return response.json();
  };

  // Stats caricato immediatamente
  const stats = await loadStats();


  return defer({
    dataPromise: loadAnime(),
    carouselPromise: loadCarouselPosters(),
    stats,
    urlParams: {
      search,
      generi,
      voto,
      order_by,
      lingua,
    },
  });
}


export default function AnimeIndexRoute() {
  const { dataPromise, carouselPromise, urlParams, stats } =
    useLoaderData<typeof loader>();

  return (
    <section className="flex-1 flex flex-col bg-ink min-h-screen">
      {/* Hero Carousel */}
      <Suspense fallback={<VerticalSkeleton />}>
        <Await resolve={carouselPromise}>
          {(posters) => (
            <div className="animate-in fade-in duration-700">
              <VerticalCarousel title="Anime" posters={posters} description="Dalle serie storiche alle ultime stagioni, doppiate e sottotitolate in italiano." />
            </div>
          )}
        </Await>
      </Suspense>

      {/* Anime Content */}
      <Suspense fallback={<SkeletonGrid />}>
        <Await
          resolve={dataPromise}
          errorElement={<div className="p-20 text-center text-red-500">Errore caricamento.</div>}
        >
          {(resolvedData) => (
            <MediaContent 
              type="anime"
              initialData={resolvedData}
              initialParams={urlParams}
              stats={stats}
            />
          )}
        </Await>
      </Suspense>
    </section>
  );
}