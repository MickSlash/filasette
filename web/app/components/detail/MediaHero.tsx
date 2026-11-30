import { forwardRef, useState } from "react";
import { Link } from "@remix-run/react";
import clsx from "clsx";
import { CATALOG_PATH, type DetailMedia, type PrimaryAction } from "./types";
import { FavoriteButton, PrimaryButton, TrailerButton, WatchLaterButton } from "./DetailActions";
import AddToListButton from "~/components/lists/AddToListButton";
import { WatchedButton } from "~/components/watched/WatchedRing";
import { HeroGradients, MediaMetaRow, Reveal, TitleLogo } from "./MediaMeta";

function HeroBackdrop({ backdrop, poster }: { backdrop?: string | null; poster: string }) {
  const src = backdrop || poster;
  const posterOnly = !backdrop;

  return (
    <div
      aria-hidden
      className="absolute inset-x-0 top-0 -z-10 h-[min(68vh,560px)] overflow-hidden sm:h-[min(70vh,640px)] lg:inset-y-0 lg:h-auto"
    >
      {/* Composizione scura di base: visibile anche senza immagini */}
      <div className="absolute inset-0 bg-[linear-gradient(180deg,#141416,#0a0a0b)]" />
      {src && (
        <img
          src={src}
          alt=""
          decoding="async"
          {...{ fetchpriority: "high" }}
          className={clsx(
            "absolute h-full w-full animate-detail-backdrop object-cover motion-reduce:animate-none",
            posterOnly
              ? "inset-0 object-[50%_15%] lg:left-auto lg:w-[52%] lg:[mask-image:linear-gradient(to_left,black_45%,transparent)]"
              : "inset-0 object-[50%_22%]",
          )}
        />
      )}
      <HeroGradients />
    </div>
  );
}

interface MediaHeroProps {
  media: DetailMedia;
  summary?: string | null;
  primaryAction: PrimaryAction | null;
  isLogged: boolean;
  onOpenTrailer: () => void;
  /** Visto per intero (il film, o tutti gli episodi) */
  watched?: boolean;
  /** C'è qualcosa da segnare (le serie senza episodi no) */
  canMarkTitle?: boolean;
  onToggleWatched?: () => void;
}

const MediaHero = forwardRef<HTMLElement, MediaHeroProps>(function MediaHero(
  { media, summary, primaryAction, isLogged, onOpenTrailer, watched = false, canMarkTitle = false, onToggleWatched },
  ref,
) {
  const [expanded, setExpanded] = useState(false);
  const description = media.description?.trim() ?? "";
  const canExpand = description.length > 220;

  return (
    <section ref={ref} aria-labelledby="media-title" className="relative isolate overflow-hidden">
      <HeroBackdrop backdrop={media.backdrop} poster={media.poster} />

      <div className="mx-auto flex w-full max-w-page flex-col justify-end px-5 pb-10 pt-[min(44vh,360px)] sm:px-8 sm:pt-[min(48vh,440px)] lg:min-h-[min(86vh,900px)] lg:px-12 lg:pb-20 lg:pt-36">
        <div className="max-w-[46rem]">
          <Reveal delay={80}>
            <TitleLogo title={media.title} logo={media.logo} id="media-title" />
          </Reveal>

          <Reveal delay={180} className="mt-5 sm:mt-6">
            <MediaMetaRow
              kind={media.kind}
              rating={media.rating}
              items={[media.year, summary || media.duration]}
              language={media.language}
              quality={media.quality}
              ageRating={media.ageRating}
            />
          </Reveal>

          {media.genres.length > 0 && (
            <Reveal delay={240} className="mt-4">
              <ul className="flex flex-wrap gap-2" aria-label="Generi">
                {media.genres.map((genre) => (
                  <li key={genre}>
                    <Link
                      to={`${CATALOG_PATH[media.kind]}?generi=${encodeURIComponent(genre)}`}
                      prefetch="intent"
                      className="inline-flex rounded-md border border-white/15 px-2.5 py-1 text-xs font-medium text-white/70 backdrop-blur-sm transition-colors hover:border-white/30 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 sm:text-[13px]"
                    >
                      {genre}
                    </Link>
                  </li>
                ))}
              </ul>
            </Reveal>
          )}

          {description && (
            <Reveal delay={300} className="mt-5">
              <p
                id="media-description"
                className={clsx(
                  "max-w-2xl text-[15px] leading-relaxed text-white/65 sm:text-base",
                  !expanded && canExpand && "line-clamp-3",
                )}
              >
                {description}
              </p>
              {canExpand && (
                <button
                  type="button"
                  onClick={() => setExpanded((v) => !v)}
                  aria-expanded={expanded}
                  aria-controls="media-description"
                  className="mt-1.5 rounded text-sm font-semibold text-white underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
                >
                  {expanded ? "Mostra meno" : "Mostra altro"}
                </button>
              )}
            </Reveal>
          )}

          <Reveal delay={380} className="mt-8 flex flex-wrap items-center gap-3">
            <PrimaryButton action={primaryAction} className="w-full sm:w-auto" />
            {/* Su telefono occupa tutta la riga (fino al cuore dei preferiti, se c'è): stessa larghezza del pulsante sopra */}
            {media.trailer && <TrailerButton onClick={onOpenTrailer} className="flex-1 sm:flex-none" />}
            {isLogged && <FavoriteButton kind={media.kind} mediaId={media.id} title={media.title} />}
            {isLogged && <WatchLaterButton kind={media.kind} mediaId={media.id} title={media.title} />}
            {isLogged && <AddToListButton kind={media.kind} mediaId={media.id} title={media.title} />}
            {isLogged && canMarkTitle && onToggleWatched && (
              <WatchedButton
                watched={watched}
                onToggle={onToggleWatched}
                title={media.kind === "film" ? media.title : `${media.title}, tutti gli episodi`}
                markText={media.kind === "film" ? "Tieni premuto: visto" : "Tieni premuto: tutto visto"}
              />
            )}
          </Reveal>
        </div>
      </div>
    </section>
  );
});

export default MediaHero;
