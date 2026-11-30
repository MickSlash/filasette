import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, isRouteErrorResponse, useRouteError } from "@remix-run/react";
import type { LinksFunction } from "@remix-run/node";
import { AnimatePresence, MotionConfig } from "framer-motion";
import { ArrowLeft, Pencil } from "lucide-react";
import MediaComments from "~/components/MediaComments";
import ImageGallery from "~/components/ImageGallery";
import CardGenres from "~/components/CardGenres";
import type { AnimeComment } from "~/types/anime";
import MediaHero from "./MediaHero";
import StickyDetailBar from "./StickyDetailBar";
import EpisodeBrowser, { episodeKey } from "./EpisodeBrowser";
import MediaGallerySection from "./MediaGallerySection";
import TrailerModal from "./TrailerModal";
import SimilarTitles from "./SimilarTitles";
import { useRootUser } from "./hooks";
import { CATALOG_PATH, GENRE_TYPE, type DetailEpisode, type DetailMedia, type DetailSeason, type PrimaryAction, type SimilarTitle } from "./types";
import { toggleWatched } from "~/components/watched/toggleWatched";
import { useWatchedStore } from "~/stores/watchedStore";

/** I font sono caricati per tutto il sito da root.tsx: qui non serve altro. */
export const detailLinks: LinksFunction = () => [];

/** Prossimo episodio da guardare: dopo l'ultimo visto, altrimenti il primo disponibile. */
function getPrimaryAction(media: DetailMedia, seasons: DetailSeason[]): PrimaryAction | null {
  if (media.kind === "film") {
    return media.filmLink ? { href: media.filmLink, label: "Guarda il film" } : null;
  }

  const ordered = [...seasons.filter((s) => !s.isSpecial), ...seasons.filter((s) => s.isSpecial)];
  const flat = ordered.flatMap((season) =>
    season.episodes.filter((episode) => episode.link).map((episode) => ({ season, episode })),
  );
  if (flat.length === 0) return null;

  let lastCompleted = -1;
  flat.forEach((item, index) => {
    if (item.episode.completed) lastCompleted = index;
  });
  const resuming = lastCompleted >= 0 && lastCompleted < flat.length - 1;
  const { season, episode } = flat[resuming ? lastCompleted + 1 : 0];

  const detail = season.isSpecial
    ? "Speciale"
    : `S${season.number ?? 1} · E${episode.number ?? 1}`;
  return { href: episode.link!, label: resuming ? "Riprendi" : "Guarda", detail };
}

/** Anime e serie sono visti quando lo sono tutti gli episodi; gli speciali (`stagione_speciali`) non contano */
function allEpisodesWatched(seasons: DetailSeason[]) {
  const episodes = seasons.flatMap((season) => season.episodes.filter((episode) => !episode.special));
  return episodes.length > 0 && episodes.every((episode) => episode.completed);
}

function seasonSummary(seasons: DetailSeason[]) {
  const regular = seasons.filter((s) => !s.isSpecial);
  if (regular.length === 0) return null;
  const episodes = regular.reduce((sum, s) => sum + s.episodes.length, 0);
  const seasonsLabel = `${regular.length} ${regular.length === 1 ? "stagione" : "stagioni"}`;
  return episodes > 0 ? `${seasonsLabel} · ${episodes} episodi` : seasonsLabel;
}

interface MediaDetailPageProps {
  media: DetailMedia;
  seasons?: DetailSeason[];
  comments: AnimeComment[];
  /** Titoli simili caricati in streaming dal loader (defer) */
  similar?: Promise<SimilarTitle[]>;
  /** Card che presenta Premium (vantaggi del profilo), mostrata solo a chi non è Premium */
  upsell?: ReactNode;
}

/** Sempre lo stesso array per i film: il "visto" cambiato a mano si azzera solo quando cambiano i dati */
const NO_SEASONS: DetailSeason[] = [];

export default function MediaDetailPage({ media, seasons: loadedSeasons = NO_SEASONS, comments, similar, upsell }: MediaDetailPageProps) {
  const { user, isLogged, isPremium, isStaff } = useRootUser();
  const [trailerOpen, setTrailerOpen] = useState(false);
  const [galleryIndex, setGalleryIndex] = useState<number | null>(null);
  const [showSticky, setShowSticky] = useState(false);
  const heroRef = useRef<HTMLElement>(null);

  // "Visto" cambiato a mano in questa pagina (per episodio, o per il film), sopra i dati del loader
  const [marked, setMarked] = useState<Record<string, boolean>>({});
  const [filmMarked, setFilmMarked] = useState<boolean | null>(null);
  useEffect(() => {
    setMarked({});
    setFilmMarked(null);
  }, [media.id, loadedSeasons]);
  const seasons = useMemo(
    () =>
      Object.keys(marked).length === 0
        ? loadedSeasons
        : loadedSeasons.map((season) => ({
            ...season,
            episodes: season.episodes.map((episode) => {
              const value = marked[episodeKey(episode)];
              return value === undefined ? episode : { ...episode, completed: value };
            }),
          })),
    [loadedSeasons, marked],
  );
  const titleWatched = media.kind === "film" ? (filmMarked ?? media.completed) : allEpisodesWatched(seasons);

  // Le locandine del resto del sito seguono quello che dice la scheda
  const setTitle = useWatchedStore((s) => s.setTitle);
  useEffect(() => {
    if (isLogged) setTitle(media.absoluteUrl, titleWatched);
  }, [isLogged, media.absoluteUrl, titleWatched, setTitle]);

  const toggleEpisode = useCallback(
    (season: DetailSeason, episode: DetailEpisode) => {
      if (media.kind === "film") return;
      const key = episodeKey(episode);
      const label = season.isSpecial ? `${media.title} · ${episode.title}` : `${media.title} · S${season.number ?? 1} E${episode.number ?? "?"}`;
      toggleWatched({
        request: { tipo: media.kind, episodio: episode.id, speciale: Boolean(episode.special), visto: !episode.completed },
        label,
        apply: (watched) => setMarked((prev) => ({ ...prev, [key]: watched })),
      });
    },
    [media.kind, media.title],
  );

  const toggleTitle = useCallback(() => {
    const slug = media.absoluteUrl.replace(/\/+$/, "").split("/").pop() ?? "";
    const next = !titleWatched;
    const apply =
      media.kind === "film"
        ? (watched: boolean) => setFilmMarked(watched)
        : (watched: boolean) =>
            setMarked((prev) => {
              const all = { ...prev };
              for (const season of loadedSeasons) for (const episode of season.episodes) if (!episode.special) all[episodeKey(episode)] = watched;
              return all;
            });
    toggleWatched({ request: { tipo: media.kind, slug, visto: next }, label: media.title, apply, href: media.absoluteUrl });
  }, [media.kind, media.title, media.absoluteUrl, titleWatched, loadedSeasons]);

  const primaryAction = useMemo(() => getPrimaryAction(media, seasons), [media, seasons]);
  const hasSeasons = seasons.length > 0;
  const hasMedia = Boolean(media.trailer) || media.screenshots.length > 0;

  // La barra compatta compare quando l'hero è uscita dallo schermo (sotto la navbar di 64px)
  useEffect(() => {
    const hero = heroRef.current;
    if (!hero || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => setShowSticky(!entry.isIntersecting && entry.boundingClientRect.top < 0),
      { rootMargin: "-64px 0px 0px 0px" },
    );
    observer.observe(hero);
    return () => observer.disconnect();
  }, []);

  // Chiude trailer e gallery quando si passa a un altro titolo
  useEffect(() => {
    setTrailerOpen(false);
    setGalleryIndex(null);
  }, [media.id]);

  const sections = [
    hasSeasons && { id: "episodi", label: "Episodi" },
    hasMedia && { id: "media", label: "Trailer e immagini" },
    { id: "commenti", label: "Commenti" },
  ].filter((s): s is { id: string; label: string } => Boolean(s));

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-ink text-white">
        <MediaHero
          ref={heroRef}
          media={media}
          summary={media.kind === "film" ? null : seasonSummary(seasons)}
          primaryAction={primaryAction}
          isLogged={isLogged}
          onOpenTrailer={() => setTrailerOpen(true)}
          watched={titleWatched}
          canMarkTitle={media.kind === "film" || seasons.some((season) => season.episodes.some((episode) => !episode.special))}
          onToggleWatched={toggleTitle}
        />

        {isStaff && (
          <Link
            to={`/admin/modifica/${media.kind}/${media.id}`}
            className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] right-5 z-40 inline-flex h-10 md:bottom-5 items-center gap-2 rounded-xl border border-line bg-ink-2/90 px-4 text-sm font-medium text-white/85 shadow-[0_12px_40px_-12px_rgba(0,0,0,0.9)] backdrop-blur-xl transition hover:border-white/25 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
          >
            <Pencil className="h-4 w-4" aria-hidden />
            Modifica
          </Link>
        )}

        <StickyDetailBar
          visible={showSticky}
          title={media.title}
          poster={media.poster}
          sections={sections}
          primaryAction={primaryAction}
        />

        <div className="mx-auto w-full max-w-page space-y-20 px-5 pb-24 pt-4 sm:space-y-24 sm:px-8 lg:px-12">
          {hasSeasons && (
            <EpisodeBrowser
              id="episodi"
              seasons={seasons}
              fallbackImage={media.backdrop || media.poster}
              isLogged={isLogged}
              onToggleEpisode={toggleEpisode}
            />
          )}

          {hasMedia && (
            <MediaGallerySection
              id="media"
              title={media.title}
              trailer={media.trailer}
              poster={media.backdrop || media.poster}
              screenshots={media.screenshots}
              onOpenImage={setGalleryIndex}
            />
          )}

          {!isPremium && upsell}

          {/* La sezione (titolo compreso) è dentro MediaComments: qui solo l'ancora per la navigazione */}
          <div id="commenti" className="scroll-mt-36">
            <MediaComments
              mediaId={media.absoluteUrl}
              comments={comments}
              currentUser={user?.user}
              isStaff={isStaff}
              currentUserAvatar={user?.immagine_profilo}
              currentUserBorder={user?.bordo_profilo ?? undefined}
              animatedImage={typeof user?.commento_immagine === "object" ? user.commento_immagine?.immagine_animata : undefined}
              staticImage={user?.background_image}
            />
          </div>

          {media.genres.length > 0 && (
            <section aria-labelledby="generi-title">
              <h2 id="generi-title" className="font-display text-[1.6rem] font-semibold leading-tight tracking-[-0.02em] text-white sm:text-[2rem]">
                Esplora per genere
              </h2>
              <CardGenres type={GENRE_TYPE[media.kind]} genres={media.genres} />
            </section>
          )}

          {similar && <SimilarTitles id="simili" similar={similar} />}
        </div>

        {media.trailer && (
          <TrailerModal
            open={trailerOpen}
            onClose={() => setTrailerOpen(false)}
            src={media.trailer}
            title={media.title}
            poster={media.backdrop || media.poster}
          />
        )}

        <AnimatePresence>
          {galleryIndex !== null && (
            <ImageGallery
              key="gallery"
              images={media.screenshots}
              initialIndex={galleryIndex}
              title={media.title}
              onClose={() => setGalleryIndex(null)}
            />
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}

const KIND_COPY = {
  anime: { notFound: "Non abbiamo trovato questo anime.", back: "Torna agli anime" },
  film: { notFound: "Non abbiamo trovato questo film.", back: "Torna ai film" },
  serietv: { notFound: "Non abbiamo trovato questa serie TV.", back: "Torna alle serie TV" },
} as const;

/** Pagina d'errore condivisa dalle tre route di dettaglio */
export function DetailErrorBoundary({ kind }: { kind: DetailMedia["kind"] }) {
  const error = useRouteError();
  const copy = KIND_COPY[kind];
  const notFound = isRouteErrorResponse(error) && error.status === 404;

  return (
    <div className="flex min-h-[70vh] items-center justify-center bg-ink px-5 pt-24 text-white">
      <div className="max-w-md text-center">
        <p className="font-display text-7xl font-semibold tracking-[-0.04em] text-white/15">{notFound ? "404" : "Ops"}</p>
        <h1 className="mt-4 font-display text-2xl font-semibold tracking-[-0.02em]">
          {notFound ? copy.notFound : "Si è verificato un errore imprevisto."}
        </h1>
        <p className="mt-2 text-white/60">
          {notFound ? "Torna al catalogo per continuare a esplorare." : "Riprova tra qualche istante."}
        </p>
        <Link
          to={CATALOG_PATH[kind]}
          prefetch="intent"
          className="mt-8 inline-flex h-11 items-center gap-2 rounded-xl bg-white px-5 text-sm font-semibold text-ink transition-colors hover:bg-white/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden />
          {copy.back}
        </Link>
      </div>
    </div>
  );
}
