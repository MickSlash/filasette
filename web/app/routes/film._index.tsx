import { apiUrl } from "~/utils/lcApi.server";
import { listPath, pageMeta, pageSuffix } from "~/utils/seo";
import { keepCatalogList } from "~/utils/catalogList";
import { defer, type LoaderFunctionArgs, type MetaFunction } from "@remix-run/node";
import { Await, useLoaderData } from "@remix-run/react";
import type { FilmApiResponse } from "~/types/film";
import { Suspense } from "react";
import SkeletonGrid from "~/components/SkeletonCard";
import VerticalCarousel from "~/components/Hero";
import { PosterProps } from "~/types/types";
import VerticalSkeleton from "~/components/VerticalSkeleton";
import { MediaContent } from "~/components/MediaContent";

export const shouldRevalidate = keepCatalogList;

export const meta: MetaFunction = ({ matches, location }) =>
  pageMeta({
    matches,
    title: `Film in streaming in italiano${pageSuffix(location.search)} | Filasette`,
    description: "Guarda film in streaming in italiano: novità e grandi classici, filtrati per genere e voto. Scegli cosa vedere stasera su Filasette.",
    path: listPath("/film", location.search),
  });

export async function loader({ request }: LoaderFunctionArgs) {
  const url = new URL(request.url);
  const search = url.searchParams.get("q")?.trim() ?? "";
  const pageParam = url.searchParams.get("page");
  const currentPage = pageParam ? Math.max(Number(pageParam) || 1, 1) : 1;

  // Parametri filtri (matching Django API)
  const generi = url.searchParams.get("generi") || "";
  const voto = url.searchParams.get("voto") || "";
  const order_by = url.searchParams.get("order_by") || "";

  const listEndpoint = process.env.FILM_LIST_ENDPOINT || apiUrl("film/");
  const posterEndpoint = process.env.FILM_POSTER_ENDPOINT || apiUrl("media_poster/?media_type=film");

    const loadFilm = async (): Promise<FilmApiResponse> => {
      let listUrl: URL;
      try {
        listUrl = new URL(listEndpoint);
      } catch {
        throw new Error("Endpoint error"); // Gestione semplificata per brevità
      }

      // Set params
      listUrl.searchParams.set("page", currentPage.toString());
      if (search) listUrl.searchParams.set("search", search);
      if (generi) listUrl.searchParams.set("generi", generi);
      if (voto) listUrl.searchParams.set("voto", voto);
      if (order_by) listUrl.searchParams.set("order_by", order_by);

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

  return defer({
    dataPromise: loadFilm(),
    carouselPromise: loadCarouselPosters(),
    urlParams: {
      search,
      generi,
      voto,
      order_by
    }
  });
}

export default function FilmIndexRoute() {
  const { dataPromise, carouselPromise, urlParams } = useLoaderData<typeof loader>();

  return (
    <section className="flex-1 flex flex-col bg-ink min-h-screen">
      {/* Hero Carousel */}
      <Suspense fallback={<VerticalSkeleton />}>
        <Await resolve={carouselPromise}>
          {(posters) => (
            <div className="animate-in fade-in duration-700">
              <VerticalCarousel title="Film" posters={posters} description="Grandi classici, animazione e uscite recenti, da guardare quando vuoi." />
            </div>
          )}
        </Await>
      </Suspense>


      {/* Film Content */}
      <Suspense fallback={<SkeletonGrid />}>
        <Await
          resolve={dataPromise}
          errorElement={
            <div className="p-20 text-center text-red-500">
              Errore nel caricamento dei Film.
            </div>
          }
        >
          {(resolvedData) => (
            <MediaContent
              type="film"
              initialData={resolvedData}
              initialParams={urlParams}
            />
          )}
        </Await>
      </Suspense>
    </section>
  )

}
