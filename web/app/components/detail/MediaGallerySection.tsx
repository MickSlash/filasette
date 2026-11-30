import clsx from "clsx";
import VideoPlayer from "~/components/VideoTrailer";
import type { DetailScreenshot } from "./types";
import { fallbackToOriginal, thumb, thumbSrcSet } from "~/utils/img";

interface MediaGallerySectionProps {
  id: string;
  title: string;
  trailer?: string | null;
  poster?: string | null;
  screenshots: DetailScreenshot[];
  onOpenImage: (index: number) => void;
}

// Righe della griglia accanto al trailer (lg+): la colonna prende l'altezza esatta del trailer
const ROWS: Record<number, string> = { 1: "lg:grid-rows-1", 2: "lg:grid-rows-2", 3: "lg:grid-rows-3" };

/** Trailer e screenshot: larghezza contenuta anche su monitor ultrawide. */
export default function MediaGallerySection({ id, title, trailer, poster, screenshots, onOpenImage }: MediaGallerySectionProps) {
  const shots = screenshots.slice(0, 6);
  if (!trailer && shots.length === 0) return null;

  const beside = Boolean(trailer) && shots.length > 0;
  // Fino a 3 immagini in colonna singola, poi due colonne: le celle restano vicine al 16:9
  const twoColumns = shots.length > 3;
  const rows = twoColumns ? Math.ceil(shots.length / 2) : shots.length;

  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-36">
      <h2 id={`${id}-title`} className="font-display text-[1.6rem] font-semibold leading-tight tracking-[-0.02em] text-white sm:text-[2rem]">
        Trailer e immagini
      </h2>

      <div
        className={clsx(
          "mt-6 grid gap-4",
          beside && (twoColumns ? "lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]" : "lg:grid-cols-[minmax(0,3fr)_minmax(0,1fr)]"),
        )}
      >
        {trailer && (
          <div className="aspect-video overflow-hidden rounded-2xl bg-black shadow-[0_30px_80px_-40px_rgba(0,0,0,0.9)] ring-1 ring-white/10">
            <VideoPlayer src={trailer} title={title} poster={poster ?? undefined} />
          </div>
        )}

        {shots.length > 0 && (
          <ul
            aria-label="Screenshot"
            className={clsx(
              "-mx-5 flex snap-x gap-3 overflow-x-auto px-5 pb-1 scroll-px-5 scrollbar-hide sm:mx-0 sm:scroll-px-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0 sm:pb-0",
              beside && [
                "lg:h-full lg:gap-4",
                twoColumns ? "lg:grid-cols-2" : "lg:grid-cols-1",
                ROWS[rows],
              ],
            )}
          >
            {shots.map((shot, index) => (
              <li key={shot.id} className={clsx("w-[72%] shrink-0 snap-start sm:w-auto", beside && "lg:min-h-0")}>
                <button
                  type="button"
                  onClick={() => onOpenImage(index)}
                  aria-label={`Apri screenshot ${index + 1} di ${screenshots.length}`}
                  className={clsx(
                    "group relative block aspect-video w-full overflow-hidden rounded-xl bg-ink-3 ring-1 ring-white/10 transition-shadow duration-200 hover:ring-white/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80",
                    beside && "lg:aspect-auto lg:h-full",
                  )}
                >
                  <img
                    src={thumb(shot.immagini, 720)}
                    srcSet={thumbSrcSet(shot.immagini, [480, 720, 1080])}
                    sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 85vw"
                    onError={fallbackToOriginal(shot.immagini)}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04] motion-reduce:transition-none"
                  />
                  <span className="absolute inset-0 bg-gradient-to-t from-black/40 to-transparent opacity-0 transition-opacity duration-200 group-hover:opacity-100" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
