import { memo, useEffect, useRef, useState, type CSSProperties } from "react";
import { Link } from "@remix-run/react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Star } from "lucide-react";
import clsx from "clsx";
import { CardFlag, kindFromHref } from "./LanguageFlag";
import CardPreview from "./CardPreview";
import { fallbackToOriginal, thumb, thumbSrcSet } from "~/utils/img";
import { useRootUser } from "~/components/detail/hooks";
import { useHold } from "~/components/watched/useHold";
import { WatchedRing } from "~/components/watched/WatchedRing";
import { toggleWatched } from "~/components/watched/toggleWatched";
import { useTitleWatched } from "~/stores/watchedStore";
import { titleFromHref } from "~/utils/watched";

/** Dopo il lungo tocco il velo resta un attimo, per vedere la spunta che scoppia */
const FLASH_MS = 900;

/** Unisce due gruppi di gestori: se hanno lo stesso evento (es. onPointerDown) si chiamano tutti e due */
function mergeHandlers(a: Record<string, unknown>, b: Record<string, unknown>) {
  const out: Record<string, unknown> = { ...a, ...b };
  for (const [key, second] of Object.entries(b)) {
    const first = a[key];
    if (typeof first === "function" && typeof second === "function") {
      out[key] = (event: unknown) => {
        first(event);
        second(event);
      };
    }
  }
  return out;
}

export interface PosterCardProps {
  href: string;
  title: string;
  poster: string;
  rating?: number | null;
  year?: string | null;
  /** Lingua ("ITA", "SUB-ITA"): bandiera nell'angolo, per anime, film e serie TV */
  language?: string | null;
  /** Posizione nella lista: scagliona l'animazione d'ingresso (omessa = nessuna animazione) */
  index?: number;
  /** Anteprima al passaggio del mouse (trama, generi, Guarda/Preferiti); attiva di default */
  preview?: boolean;
}

/**
 * Card con locandina: riflesso al passaggio del mouse, voto, lingua, titolo e anno sempre visibili.
 * Con l'accesso mostra "Visto" sui titoli visti per intero; su telefono e tablet si tiene premuta
 * per segnarla o toglierla (col mouse c'è il pulsante nell'anteprima).
 */
const PosterCard = memo(function PosterCard({ href, title, poster, rating, year, language, index, preview = true }: PosterCardProps) {
  const hasRating = typeof rating === "number" && Number.isFinite(rating) && rating > 0;
  const animated = typeof index === "number";
  const { isLogged } = useRootUser();
  const target = titleFromHref(href);
  const canMark = isLogged && Boolean(target);
  const watched = useTitleWatched(href, canMark);
  const [flash, setFlash] = useState(false);
  const flashTimer = useRef<number>();
  useEffect(() => () => window.clearTimeout(flashTimer.current), []);

  const { holding, pointerProps } = useHold({
    disabled: !canMark,
    pointerTypes: ["touch", "pen"],
    onComplete: () => {
      if (!target) return;
      setFlash(true);
      window.clearTimeout(flashTimer.current);
      flashTimer.current = window.setTimeout(() => setFlash(false), FLASH_MS);
      toggleWatched({ request: { tipo: target.kind, slug: target.slug, visto: !watched }, label: title, href });
    },
  });
  const veiled = holding || flash;

  return (
    <CardPreview href={href} title={title} poster={poster}>
      {({ ref, hoverProps }) => (
        <Link
          ref={ref}
          {...mergeHandlers(preview ? hoverProps : {}, canMark ? pointerProps : {})}
          to={href}
          prefetch="intent"
          className={clsx(
            "group block rounded-[10px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 focus-visible:ring-offset-2 focus-visible:ring-offset-ink",
            animated && "animate-detail-fade-up motion-reduce:animate-none",
            canMark && "select-none [-webkit-touch-callout:none]",
          )}
          style={animated ? ({ animationDelay: `${Math.min((index % 20) * 35, 600)}ms` } as CSSProperties) : undefined}
        >
          <div className="relative aspect-[2/3] overflow-hidden rounded-[10px] bg-ink-3 shadow-[0_1px_0_rgba(255,255,255,0.04)_inset] ring-1 ring-line transition-[transform,box-shadow] duration-300 ease-out group-hover:-translate-y-1 group-hover:shadow-[0_28px_50px_-28px_rgba(0,0,0,1)] group-hover:ring-white/20 motion-reduce:transition-none">
            {poster && (
              <img
                // Versione ridotta (WebP): il browser sceglie la larghezza giusta per lo schermo
                src={thumb(poster, 360)}
                srcSet={thumbSrcSet(poster, [240, 360, 480])}
                sizes="(min-width: 1536px) 15vw, (min-width: 1024px) 19vw, (min-width: 640px) 30vw, 46vw"
                onError={fallbackToOriginal(poster)}
                alt=""
                loading="lazy"
                decoding="async"
                className="h-full w-full object-cover transition-[transform,filter] duration-500 ease-out group-hover:scale-[1.03] group-hover:brightness-110 motion-reduce:transition-none"
              />
            )}
            {/* Velo sottile in alto: il voto e la bandiera restano leggibili su ogni locandina */}
            <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black/45 to-transparent" />
            {/* Riflesso di luce che attraversa la locandina al passaggio del mouse */}
            <div className="keyvisual-reflection pointer-events-none motion-reduce:hidden" />
            {hasRating && (
              <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-md bg-black/55 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-white ring-1 ring-inset ring-white/10 backdrop-blur-md">
                <Star className="h-3 w-3 fill-amber-400 text-amber-400" aria-hidden />
                {rating!.toFixed(1)}
                <span className="sr-only"> su 10</span>
              </span>
            )}
            <CardFlag language={language} kind={kindFromHref(href)} />
            <AnimatePresence initial={false}>
              {watched && (
                <motion.span
                  key="visto"
                  initial={{ opacity: 0, scale: 0.6 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.7 }}
                  transition={{ type: "spring", stiffness: 500, damping: 22 }}
                  className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-full bg-emerald-500 py-0.5 pl-1 pr-2 text-[11px] font-semibold text-white shadow-[0_6px_18px_-6px_rgba(16,185,129,0.8)] ring-1 ring-inset ring-white/20"
                >
                  <Check className="h-3 w-3" strokeWidth={3} aria-hidden />
                  Visto
                </motion.span>
              )}
            </AnimatePresence>
            {canMark && (
              <div
                aria-hidden
                className={clsx(
                  "pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/60 backdrop-blur-[2px] transition-opacity duration-200 motion-reduce:transition-none",
                  veiled ? "opacity-100 delay-75" : "opacity-0",
                )}
              >
                <WatchedRing watched={watched} holding={holding} size="lg" />
                <span className="px-2 text-center text-[12.5px] font-semibold leading-tight text-white">
                  {holding ? (watched ? "Togli dai visti…" : "Segna come visto…") : watched ? "Visto!" : "Non visto"}
                </span>
              </div>
            )}
          </div>
          <h3 className="mt-3 line-clamp-1 text-[14px] font-medium leading-snug text-white/85 transition-colors group-hover:text-white sm:text-[15px]">
            {title}
            {watched && <span className="sr-only"> (visto)</span>}
          </h3>
          {year && <p className="mt-0.5 text-[12px] tabular-nums text-white/40">{year}</p>}
        </Link>
      )}
    </CardPreview>
  );
});

export default PosterCard;

export function PosterCardSkeleton() {
  return (
    <div aria-hidden>
      <div className="aspect-[2/3] animate-pulse rounded-[10px] bg-white/[0.04] motion-reduce:animate-none" />
      <div className="mt-3 h-3.5 w-3/4 animate-pulse rounded bg-white/[0.05] motion-reduce:animate-none" />
      <div className="mt-2 h-3 w-1/2 animate-pulse rounded bg-white/[0.04] motion-reduce:animate-none" />
    </div>
  );
}
