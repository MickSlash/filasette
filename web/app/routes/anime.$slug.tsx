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
import type { AnimeResult } from "~/types/anime";
import MediaDetailPage, { DetailErrorBoundary, detailLinks } from "~/components/detail/MediaDetailPage";
import type { SimilarTitle } from "~/components/detail/types";
import { toDetailMedia, toDetailSeasons } from "~/components/detail/mapMedia";
import { handleMediaCommentAction } from "~/utils/mediaComments.server";
import { getSimilarTitles } from "~/utils/similarTitles.server";

export const links = detailLinks;

export const meta: MetaFunction<typeof loader> = ({ data, matches }) => {
  const media = data?.anime;
  if (!media) return [{ title: "Titolo non trovato | Filasette" }, { name: "robots", content: "noindex" }];
  return titleMeta({
    matches,
    kind: "anime",
    title: media.titolo,
    description: media.descrizione,
    path: `/anime/${media.slug}`,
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

  const baseEndpoint = apiUrl("anime/");


  let detailUrl: URL;
  try {
    detailUrl = new URL(`${slug}/`, ensureTrailingSlash(baseEndpoint));
  } catch {
    throw new Error(
      "Configura ANIME_DETAIL_ENDPOINT come URL assoluto oppure usa ANIME_LIST_ENDPOINT.",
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
      "Si è verificato un problema di connessione con il dettaglio anime.",
      { status: 502 },
    );
  }

  if (response.status === 404) {
    throw new Response("Anime non trovato", { status: 404 });
  }

  if (!response.ok) {
    throw new Response("Impossibile recuperare i dettagli dell'anime.", {
      status: response.status,
    });
  }

  const payload = await response.json();
  const anime = normalizeAnime(payload);

  return defer({
    anime,
    configured: true,
    similar: getSimilarTitles("anime", anime.id, anime.genere.map((g) => g.genere)),
  });
}

function ensureTrailingSlash(value: string) {
  return value.endsWith("/") ? value : `${value}/`;
}

function normalizeAnime(payload: unknown): AnimeResult {
  if (payload && typeof payload === "object") {
    const record = payload as Record<string, unknown>;

    if (Array.isArray(record.results) && record.results.length > 0) {
      return record.results[0] as AnimeResult;
    }

    if (record.anime && typeof record.anime === "object") {
      return record.anime as AnimeResult;
    }

    if (
      "id" in record &&
      "genere" in record &&
      "absolute_url" in record &&
      "animestagioni" in record &&
      Array.isArray(record.genere) &&
      Array.isArray(record.animestagioni)
    ) {
      return record as unknown as AnimeResult;
    }
  }

  throw new Error("Risposta dell'API non valida per il dettaglio anime.");
}

export async function action({ request }: ActionFunctionArgs) {
  return handleMediaCommentAction(request);
}

export default function AnimeDetailRoute() {
  const { anime, similar } = useLoaderData<typeof loader>();
  const media = useMemo(() => (anime ? toDetailMedia(anime, "anime") : null), [anime]);
  const seasons = useMemo(() => toDetailSeasons(anime?.animestagioni, anime?.absolute_url), [anime]);

  if (!anime || !media) return null;

  return (
    <MediaDetailPage
      key={anime.id}
      media={media}
      seasons={seasons}
      comments={anime.commenti}
      similar={similar as Promise<SimilarTitle[]>}
    />
  );
}

export function ErrorBoundary() {
  return <DetailErrorBoundary kind="anime" />;
}
