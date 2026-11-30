import { apiUrl } from "~/utils/lcApi.server";
import { titleMeta } from "~/utils/seo";
import { getToken } from "~/utils/session.server";
import {
  defer,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  type MetaFunction,
} from "@remix-run/node";
import { useLoaderData } from "@remix-run/react";
import { useMemo } from "react";
import type { FilmResult } from "~/types/film";
import type { AnimeComment } from "~/types/anime";
import PremiumPromoCard from "~/components/FeatureCard";
import MediaDetailPage, { DetailErrorBoundary, detailLinks } from "~/components/detail/MediaDetailPage";
import type { SimilarTitle } from "~/components/detail/types";
import { toDetailMedia } from "~/components/detail/mapMedia";
import { handleMediaCommentAction } from "~/utils/mediaComments.server";
import { getSimilarTitles } from "~/utils/similarTitles.server";

export const links = detailLinks;

export const meta: MetaFunction<typeof loader> = ({ data, matches }) => {
  const media = data?.film;
  if (!media) return [{ title: "Titolo non trovato | Filasette" }, { name: "robots", content: "noindex" }];
  return titleMeta({
    matches,
    kind: "film",
    title: media.titolo,
    description: media.descrizione,
    path: `/film/${media.slug}`,
    poster: media.immagine_poster,
    backdrop: media.immagine_background,
    year: media.data_uscita?.slice(0, 4),
    rating: media.voto,
    genres: (media.genere ?? []).map((g) => g.genere),
  });
};

export async function loader({ params, request }: LoaderFunctionArgs) {
  const slug = params.slug;
  if (!slug) {
    throw new Response("Slug mancante", { status: 400 });
  }

  // Con il token dell'utente l'API calcola anche is_favorite (i link video sono già nella risposta)
  const token = await getToken(request);

  const baseEndpoint = apiUrl("film/");


  let detailUrl: URL;
  try {
    detailUrl = new URL(`${slug}/`, ensureTrailingSlash(baseEndpoint));
  } catch {
    throw new Error(
      "Configura film_DETAIL_ENDPOINT come URL assoluto oppure usa film_LIST_ENDPOINT.",
    );
  }

  let response: Response;
  try {
    response = await fetch(detailUrl, {
      headers: { Accept: "application/json", ...(token ? { Authorization: `Token ${token}` } : {}) },
      signal: request.signal,
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw error;
    }
    throw new Response(
      "Si è verificato un problema di connessione con il dettaglio film.",
      { status: 502 },
    );
  }

  if (response.status === 404) {
    throw new Response("Film non trovato", { status: 404 });
  }

  if (!response.ok) {
    throw new Response("Impossibile recuperare i dettagli del film.", {
      status: response.status,
    });
  }

  const payload = await response.json();
  const film = normalizefilm(payload);

  return defer({
    film,
    configured: true,
    similar: getSimilarTitles("film", film.id, film.genere.map((g) => g.genere)),
  });
}

function ensureTrailingSlash(value: string) {
  return value.endsWith("/") ? value : `${value}/`;
}

function normalizefilm(payload: unknown): FilmResult {
  if (payload && typeof payload === "object") {
    const record = payload as Record<string, unknown>;

    if (Array.isArray(record.results) && record.results.length > 0) {
      return record.results[0] as FilmResult;
    }

    if (record.film && typeof record.film === "object") {
      return record.film as FilmResult;
    }

    if (
      "id" in record &&
      "genere" in record &&
      "absolute_url" in record &&
      Array.isArray(record.genere)
    ) {
      return record as unknown as FilmResult;
    }
  }

  throw new Error("Risposta dell'API non valida per il dettaglio film.");
}

export async function action({ request }: ActionFunctionArgs) {
  return handleMediaCommentAction(request);
}

export default function MovieDetailRoute() {
  const { film, similar } = useLoaderData<typeof loader>();
  const media = useMemo(() => (film ? toDetailMedia(film, "film") : null), [film]);

  if (!film || !media) return null;

  return (
    <MediaDetailPage
      key={film.id}
      media={media}
      comments={film.commenti as unknown as AnimeComment[]}
      similar={similar as Promise<SimilarTitle[]>}
      upsell={
        <PremiumPromoCard
          title="Dai al tuo profilo un tocco in più"
          subtitle="Sfondo video animato, temi del profilo e il badge Premium accanto al tuo nome. I film restano per tutti."
          imageUrl={film.immagine_background}
        />
      }
    />
  );
}

export function ErrorBoundary() {
  return <DetailErrorBoundary kind="film" />;
}
