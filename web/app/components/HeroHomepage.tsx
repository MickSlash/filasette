import { useEffect, useState, type CSSProperties, type FocusEvent } from "react";
import { Link } from "@remix-run/react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowRight, Pause, Play } from "lucide-react";
import clsx from "clsx";
import { HeroGradients, MediaMetaRow, TitleLogo } from "~/components/detail/MediaMeta";
import { TrailerButton, focusRing, primaryButtonClass } from "~/components/detail/DetailActions";
import TrailerModal from "~/components/detail/TrailerModal";
import { KIND_LABEL, type HomeFeaturedItem } from "~/components/home/types";
import { fallbackToOriginal, thumb, thumbSrcSet } from "~/utils/img";

const SLIDE_MS = 8000;

/** Intestazione della homepage: slide dei titoli più visti, nello stile della pagina di dettaglio. */
export default function HeroHomepage({ slides }: { slides: HomeFeaturedItem[] }) {
  const [index, setIndex] = useState(0);
  const [userPaused, setUserPaused] = useState(false);
  const [interacting, setInteracting] = useState(false);
  const [trailerOpen, setTrailerOpen] = useState(false);
  const reduceMotion = useReducedMotion();

  const count = slides.length;
  const slide = slides[Math.min(index, count - 1)];
  // Con "riduci movimento" niente avanzamento automatico: si cambia slide solo a mano
  const autoplay = count > 1 && !reduceMotion;
  const running = autoplay && !userPaused && !interacting && !trailerOpen;

  // Precarica lo sfondo della slide successiva per evitare stacchi
  useEffect(() => {
    const next = slides[(index + 1) % count];
    const src = next?.backdrop || next?.poster;
    if (count > 1 && src) {
      const img = new Image();
      img.src = src;
    }
  }, [index, count, slides]);

  if (!slide) return null;

  const go = (next: number) => setIndex(((next % count) + count) % count);
  const onBlur = (event: FocusEvent<HTMLElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setInteracting(false);
  };
  const backdrop = slide.backdrop || slide.poster;

  return (
    <section
      aria-roledescription="carosello"
      aria-label="Titoli in evidenza"
      className="relative isolate overflow-hidden"
      onMouseEnter={() => setInteracting(true)}
      onMouseLeave={() => setInteracting(false)}
      onFocus={() => setInteracting(true)}
      onBlur={onBlur}
    >
      {/* Sfondo: dissolvenza incrociata con un lento zoom (disattivato con "riduci movimento") */}
      <div aria-hidden className="absolute inset-x-0 top-0 -z-10 h-[min(66vh,540px)] overflow-hidden sm:h-[min(70vh,620px)] lg:inset-y-0 lg:h-auto">
        <div className="absolute inset-0 bg-[linear-gradient(180deg,#141416,#0a0a0b)]" />
        <AnimatePresence initial={false}>
          <motion.img
            key={slide.id}
            src={backdrop}
            alt=""
            decoding="async"
            {...(index === 0 ? { fetchpriority: "high" } : {})}
            initial={{ opacity: 0, scale: 1.06 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ opacity: { duration: 0.9, ease: "easeOut" }, scale: { duration: SLIDE_MS / 1000, ease: "linear" } }}
            className="absolute inset-0 h-full w-full object-cover object-[50%_22%]"
          />
        </AnimatePresence>
        <HeroGradients />
      </div>

      <div className="mx-auto flex w-full max-w-page flex-col justify-end px-5 pb-10 pt-[min(40vh,330px)] sm:px-8 sm:pt-[min(46vh,420px)] lg:min-h-[min(80vh,820px)] lg:px-12 lg:pb-14 lg:pt-36">
        <div aria-live={running ? "off" : "polite"} className="min-h-[300px] sm:min-h-[320px] lg:min-h-0">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={slide.id}
              role="group"
              aria-roledescription="slide"
              aria-label={`${index + 1} di ${count}: ${slide.title}`}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
              className="max-w-[44rem]"
            >
              <p className="mb-5 flex items-center gap-3 text-[11px] font-semibold uppercase tracking-eyebrow text-white/60">
                <span className="h-px w-8 bg-white/40" aria-hidden />
                In evidenza · {KIND_LABEL[slide.kind]}
              </p>

              <TitleLogo as="h2" title={slide.title} logo={slide.logo} compact />

              <MediaMetaRow
                className="mt-5"
                kind={slide.kind}
                rating={slide.rating}
                items={[slide.year, slide.kind === "film" ? slide.duration : null]}
                language={slide.language}
                quality={slide.quality}
                ageRating={slide.ageRating}
              />

              {slide.description && (
                <p className="mt-5 line-clamp-2 max-w-xl text-[15px] leading-relaxed text-white/65 sm:line-clamp-3 sm:text-base">
                  {slide.description}
                </p>
              )}

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link
                  to={slide.href}
                  prefetch="intent"
                  className={clsx(primaryButtonClass, "h-12 flex-1 px-6 text-[15px] sm:h-[3.25rem] sm:flex-none sm:px-7")}
                >
                  Scopri di più
                  <ArrowRight className="h-[18px] w-[18px] transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden />
                </Link>
                {slide.trailer && <TrailerButton onClick={() => setTrailerOpen(true)} />}
              </div>
            </motion.div>
          </AnimatePresence>
        </div>

        {count > 1 && (
          <div className="mt-10 flex items-end justify-between gap-6 lg:mt-14">
            {/* Contatore e barre di avanzamento (su desktop le barre stanno sotto le miniature) */}
            <div className="flex items-center gap-4 lg:hidden">
              <p className="font-display text-sm font-medium tabular-nums text-white/50">
                <span className="text-white">{String(index + 1).padStart(2, "0")}</span> / {String(count).padStart(2, "0")}
              </p>
              <div role="group" aria-label="Scegli il titolo in evidenza" className="flex items-center gap-1.5">
                {slides.map((item, i) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => go(i)}
                    aria-label={`Mostra ${item.title}`}
                    aria-current={i === index}
                    className={clsx("flex h-8 items-center rounded", focusRing)}
                  >
                    <Progress active={i === index} width="w-7" autoplay={autoplay} running={running} onEnd={() => go(index + 1)} slideKey={`${item.id}-${index}`} />
                  </button>
                ))}
              </div>
            </div>

            {/* Desktop: miniature dei titoli in evidenza, con l'avanzamento sotto quella attiva */}
            <div role="group" aria-label="Scegli il titolo in evidenza" className="hidden flex-1 justify-end gap-3 lg:flex">
              {slides.map((item, i) => {
                const active = i === index;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => go(i)}
                    aria-label={`Mostra ${item.title}`}
                    aria-current={active}
                    className={clsx("group/thumb w-[150px] shrink-0 text-left xl:w-[170px]", focusRing, "rounded-lg")}
                  >
                    <span
                      className={clsx(
                        "relative block aspect-video overflow-hidden rounded-lg ring-1 transition duration-300",
                        active ? "ring-white/60" : "opacity-55 ring-white/10 group-hover/thumb:opacity-90",
                      )}
                    >
                      <img src={thumb(item.backdrop || item.poster, 360)} onError={fallbackToOriginal(item.backdrop || item.poster)} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
                    </span>
                    <span className={clsx("mt-2 block truncate text-[12px] font-medium transition-colors", active ? "text-white" : "text-white/45 group-hover/thumb:text-white/75")}>
                      {item.title}
                    </span>
                    <span className="mt-1.5 block">
                      <Progress active={active} width="w-full" autoplay={autoplay} running={running} onEnd={() => go(index + 1)} slideKey={`${item.id}-${index}`} />
                    </span>
                  </button>
                );
              })}
            </div>

            {autoplay && (
              <button
                type="button"
                onClick={() => setUserPaused((v) => !v)}
                aria-label={userPaused ? "Riprendi lo scorrimento automatico" : "Metti in pausa lo scorrimento automatico"}
                className={clsx(
                  "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line text-white/60 transition-colors hover:border-white/20 hover:text-white lg:self-start",
                  focusRing,
                )}
              >
                {userPaused ? <Play className="h-3.5 w-3.5 fill-current" aria-hidden /> : <Pause className="h-3.5 w-3.5 fill-current" aria-hidden />}
              </button>
            )}
          </div>
        )}
      </div>

      {slide.trailer && (
        <TrailerModal
          open={trailerOpen}
          onClose={() => setTrailerOpen(false)}
          src={slide.trailer}
          title={slide.title}
          poster={slide.backdrop || slide.poster}
        />
      )}
    </section>
  );
}

/** Barra di avanzamento della slide: si riempie in SLIDE_MS e alla fine passa alla successiva. */
function Progress({ active, width, autoplay, running, onEnd, slideKey }: { active: boolean; width: string; autoplay: boolean; running: boolean; onEnd: () => void; slideKey: string }) {
  return (
    <span className={clsx("relative block h-[2px] overflow-hidden rounded-full bg-white/15", width)}>
      {active && (
        <span
          key={slideKey}
          className={clsx("absolute inset-0 origin-left rounded-full bg-white", autoplay ? "animate-hero-progress" : "")}
          style={autoplay ? ({ animationDuration: `${SLIDE_MS}ms`, animationPlayState: running ? "running" : "paused" } as CSSProperties) : undefined}
          // L'avanzamento automatico segue la barra: in pausa si ferma anche lei
          onAnimationEnd={onEnd}
        />
      )}
    </span>
  );
}
