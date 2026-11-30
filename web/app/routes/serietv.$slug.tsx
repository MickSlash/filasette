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
import type { SerieResult } from "~/types/serietv";
import type { AnimeComment } from "~/types/anime";
import MediaDetailPage, { DetailErrorBoundary, detailLinks } from "~/components/detail/MediaDetailPage";
import type { SimilarTitle } from "~/components/detail/types";
import { toDetailMedia, toDetailSeasons } from "~/components/detail/mapMedia";
import { handleMediaCommentAction } from "~/utils/mediaComments.server";
import { getSimilarTitles } from "~/utils/similarTitles.server";

export const links = detailLinks;

export const meta: MetaFunction<typeof loader> = ({ data, matches }) => {
  const media = data?.serietv;
  if (!media) return [{ title: "Titolo non trovato | Filasette" }, { name: "robots", content: "noindex" }];
  return titleMeta({
    matches,
    kind: "serietv",
    title: media.titolo,
    description: media.descrizione,
    path: `/serietv/${media.slug}`,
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

  const baseEndpoint = apiUrl("serietv/");


  let detailUrl: URL;
  try {
    detailUrl = new URL(`${slug}/`, ensureTrailingSlash(baseEndpoint));
  } catch {
    throw new Error(
      "Configura SERIETV_DETAIL_ENDPOINT come URL assoluto oppure usa SERIETV_LIST_ENDPOINT."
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
      "Si è verificato un problema di connessione con il dettaglio Serie.",
      { status: 502 }
    );
  }

  if (response.status === 404) {
    throw new Response("Serie non trovato", { status: 404 });
  }

  if (!response.ok) {
    throw new Response("Impossibile recuperare i dettagli della Serie.", {
      status: response.status,
    });
  }

  const payload = await response.json();
  const serietv = normalizeSerie(payload);

  return defer({
    serietv,
    configured: true,
    similar: getSimilarTitles("serietv", serietv.id, serietv.genere.map((g) => g.genere)),
  });
}


export async function action({ request }: ActionFunctionArgs) {
  return handleMediaCommentAction(request);
}

function ensureTrailingSlash(value: string) {
  return value.endsWith("/") ? value : `${value}/`;
}

function normalizeSerie(payload: unknown): SerieResult {
  if (payload && typeof payload === "object") {
    const record = payload as Record<string, unknown>;

    if (Array.isArray(record.results) && record.results.length > 0) {
      return record.results[0] as SerieResult;
    }

    if (record.anime && typeof record.anime === "object") {
      return record.anime as SerieResult;
    }

    if (
      "id" in record &&
      "genere" in record &&
      "absolute_url" in record &&
      "seriestagioni" in record &&
      Array.isArray(record.genere) &&
      Array.isArray(record.seriestagioni)
    ) {
      return record as unknown as SerieResult;
    }
  }

  throw new Error("Risposta dell'API non valida per il dettaglio serie TV.");
}


export default function SerieTVDetailRoute() {
  const { serietv, similar } = useLoaderData<typeof loader>();
  const media = useMemo(() => (serietv ? toDetailMedia(serietv, "serietv") : null), [serietv]);
  const seasons = useMemo(() => toDetailSeasons(serietv?.seriestagioni, serietv?.absolute_url), [serietv]);

  if (!serietv || !media) return null;

  return (
    <MediaDetailPage
      key={serietv.id}
      media={media}
      seasons={seasons}
      comments={serietv.commenti as unknown as AnimeComment[]}
      similar={similar as Promise<SimilarTitle[]>}
    />
  );
}

export function ErrorBoundary() {
  return <DetailErrorBoundary kind="serietv" />;
}
