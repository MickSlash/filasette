import { Suspense, useRef } from "react";
import { Await, Link } from "@remix-run/react";
import { ChevronLeft, ChevronRight, Star } from "lucide-react";
import clsx from "clsx";
import { CATALOG_PATH, type SimilarTitle } from "./types";
import { fallbackToOriginal, thumb, thumbSrcSet } from "~/utils/img";

const focusRing =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 focus-visible:ring-offset-2 focus-visible:ring-offset-ink";
const ITEM_WIDTH = "w-[40%] sm:w-[28%] md:w-[22%] lg:w-[16.5%] 2xl:w-[14%]";

function Heading({ id }: { id: string }) {
  return (
    <h2 id={`${id}-title`} className="font-display text-[1.6rem] font-semibold leading-tight tracking-[-0.02em] text-white sm:text-[2rem]">
      Titoli simili
    </h2>
  );
}

function SimilarCard({ item }: { item: SimilarTitle }) {
  return (
    <Link
      to={`${CATALOG_PATH[item.kind]}/${item.slug}`}
      prefetch="intent"
      className={clsx("group block rounded-xl", focusRing)}
    >
      <div className="relative aspect-[2/3] overflow-hidden rounded-xl bg-ink-3 ring-1 ring-white/10 transition-[box-shadow,transform] duration-300 group-hover:-translate-y-1 group-hover:shadow-[0_20px_40px_-20px_rgba(0,0,0,0.9)] group-hover:ring-white/25 motion-reduce:transition-none">
        <img
          src={thumb(item.poster, 360)}
          srcSet={thumbSrcSet(item.poster, [240, 360, 480])}
          sizes="(min-width: 1024px) 16vw, (min-width: 640px) 25vw, 45vw"
          onError={fallbackToOriginal(item.poster)}
          alt=""
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04] motion-reduce:transition-none"
        />
        {item.rating && (
          <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-md bg-black/65 px-1.5 py-0.5 text-xs font-semibold text-white backdrop-blur-sm">
            <Star className="h-3 w-3 fill-amber-400 text-amber-400" aria-hidden />
            {item.rating.toFixed(1)}
          </span>
        )}
      </div>
      <p className="mt-2.5 line-clamp-1 text-sm font-semibold text-white/90 transition-colors group-hover:text-white">{item.title}</p>
      <p className="mt-0.5 line-clamp-1 text-xs text-white/50">
        {[item.year, item.genres.slice(0, 2).join(", ")].filter(Boolean).join(" · ")}
      </p>
    </Link>
  );
}

function SimilarRow({ id, items }: { id: string; items: SimilarTitle[] }) {
  const scroller = useRef<HTMLUListElement>(null);
  const scroll = (direction: 1 | -1) => {
    const el = scroller.current;
    if (el) el.scrollBy({ left: direction * el.clientWidth * 0.85, behavior: "smooth" });
  };

  const arrow =
    "hidden h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-white/[0.05] text-white/80 transition-colors hover:bg-white/[0.12] hover:text-white sm:inline-flex";

  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-36">
      <div className="flex items-end justify-between gap-4">
        <Heading id={id} />
        <div className="flex gap-2">
          <button type="button" onClick={() => scroll(-1)} aria-label="Titoli precedenti" className={clsx(arrow, focusRing)}>
            <ChevronLeft className="h-5 w-5" aria-hidden />
          </button>
          <button type="button" onClick={() => scroll(1)} aria-label="Titoli successivi" className={clsx(arrow, focusRing)}>
            <ChevronRight className="h-5 w-5" aria-hidden />
          </button>
        </div>
      </div>
      <ul
        ref={scroller}
        className="-mx-5 mt-6 flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth px-5 pb-2 pt-1 scroll-px-5 scrollbar-hide sm:mx-0 sm:px-0 sm:scroll-px-0 motion-reduce:scroll-auto"
      >
        {items.map((item) => (
          <li key={item.id} className={clsx("shrink-0 snap-start", ITEM_WIDTH)}>
            <SimilarCard item={item} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function SimilarSkeleton({ id }: { id: string }) {
  return (
    <section aria-labelledby={`${id}-title`} aria-busy="true">
      <Heading id={id} />
      <ul className="-mx-5 mt-6 flex gap-4 overflow-hidden px-5 pt-1 sm:mx-0 sm:px-0">
        {Array.from({ length: 7 }, (_, i) => (
          <li key={i} className={clsx("shrink-0", ITEM_WIDTH)}>
            <div className="aspect-[2/3] animate-pulse rounded-xl bg-white/[0.05] motion-reduce:animate-none" />
            <div className="mt-3 h-3.5 w-3/4 animate-pulse rounded bg-white/[0.05] motion-reduce:animate-none" />
            <div className="mt-2 h-3 w-1/2 animate-pulse rounded bg-white/[0.04] motion-reduce:animate-none" />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Riga "Titoli simili" caricata in streaming: la pagina non aspetta questa richiesta. */
export default function SimilarTitles({ id, similar }: { id: string; similar: Promise<SimilarTitle[]> }) {
  return (
    <Suspense fallback={<SimilarSkeleton id={id} />}>
      <Await resolve={similar} errorElement={null}>
        {(items) => (items.length > 0 ? <SimilarRow id={id} items={items as SimilarTitle[]} /> : null)}
      </Await>
    </Suspense>
  );
}
