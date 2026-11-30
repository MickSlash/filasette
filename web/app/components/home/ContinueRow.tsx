import { useRef, useState, useEffect } from "react";
import { Link } from "@remix-run/react";
import { ChevronLeft, ChevronRight, Play } from "lucide-react";
import clsx from "clsx";
import SectionHeader, { HOME_CONTAINER } from "~/components/home/SectionHeader";
import { focusRing } from "~/components/detail/DetailActions";
import type { ContinueItem } from "~/utils/homeData.server";
import { fallbackToOriginal, thumb, thumbSrcSet } from "~/utils/img";

const formatLeft = (seconds: number) => {
  const minutes = Math.max(1, Math.round(seconds / 60));
  return minutes >= 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${minutes} min`;
};

/** "Continua a guardare": card orizzontali con l'avanzamento, in una fila che scorre. */
export default function ContinueRow({ items }: { items: ContinueItem[] }) {
  const scroller = useRef<HTMLUListElement>(null);
  const [edges, setEdges] = useState({ start: true, end: true });

  const update = () => {
    const el = scroller.current;
    if (!el) return;
    setEdges({ start: el.scrollLeft <= 4, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4 });
  };
  useEffect(update, [items]);

  const scrollBy = (direction: 1 | -1) => {
    const el = scroller.current;
    if (el) el.scrollBy({ left: direction * el.clientWidth * 0.85, behavior: "smooth" });
  };

  if (!items.length) return null;

  const arrow = "inline-flex h-9 w-9 items-center justify-center rounded-lg border border-line text-white/70 transition hover:border-white/25 hover:text-white disabled:pointer-events-none disabled:opacity-30";

  return (
    <section aria-labelledby="continua-title" className={HOME_CONTAINER}>
      <SectionHeader
        id="continua"
        title="Continua a guardare"
        description="Riprendi da dove avevi lasciato."
        actions={
          items.length > 1 && (
            <div className="hidden gap-2 sm:flex">
              <button type="button" onClick={() => scrollBy(-1)} disabled={edges.start} aria-label="Indietro" className={clsx(arrow, focusRing)}>
                <ChevronLeft className="h-4 w-4" aria-hidden />
              </button>
              <button type="button" onClick={() => scrollBy(1)} disabled={edges.end} aria-label="Avanti" className={clsx(arrow, focusRing)}>
                <ChevronRight className="h-4 w-4" aria-hidden />
              </button>
            </div>
          )
        }
      />
      <div className="mt-6">
        <ul ref={scroller} onScroll={update} className="no-scrollbar -mx-5 flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-px-5 px-5 pb-2 sm:-mx-8 sm:scroll-px-8 sm:px-8 lg:-mx-12 lg:scroll-px-12 lg:px-12">
          {items.map((item) => {
            const left = item.progresso.durata - item.progresso.tempo;
            return (
              <li key={item.href} className="w-[78vw] max-w-[340px] shrink-0 snap-start sm:w-[300px]">
                <Link to={item.href} prefetch="intent" className={clsx("group block rounded-xl", focusRing)}>
                  <span className="relative block aspect-video overflow-hidden rounded-xl bg-ink-3 ring-1 ring-line transition duration-300 group-hover:ring-white/25">
                    {item.immagine && (
                      <img
                        src={thumb(item.immagine, 480)}
                        srcSet={thumbSrcSet(item.immagine, [360, 480, 720])}
                        sizes="(min-width: 640px) 300px, 78vw"
                        onError={fallbackToOriginal(item.immagine)}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03] motion-reduce:transition-none"
                      />
                    )}
                    <span className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-transparent" />
                    {/* Riproduci al passaggio del mouse */}
                    <span className="absolute inset-0 flex items-center justify-center opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100">
                      <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-white text-ink shadow-xl">
                        <Play className="ml-0.5 h-5 w-5 fill-current" aria-hidden />
                      </span>
                    </span>
                    {item.etichetta && (
                      <span className="absolute left-3 top-3 rounded-md bg-black/55 px-1.5 py-0.5 text-[11px] font-semibold text-white ring-1 ring-inset ring-white/10 backdrop-blur-md">
                        {item.etichetta}
                      </span>
                    )}
                    <span className="absolute inset-x-3 bottom-3 block h-[3px] overflow-hidden rounded-full bg-white/25">
                      <span className="block h-full rounded-full bg-white" style={{ width: `${item.prossimo ? 0 : Math.max(3, item.progresso.percentuale)}%` }} />
                    </span>
                  </span>
                  <span className="mt-3 block truncate text-[15px] font-medium text-white/90 group-hover:text-white">{item.titolo}</span>
                  <span className="mt-0.5 block truncate text-[13px] text-white/45">
                    {item.prossimo
                      ? `Prossimo episodio${item.nome_episodio ? ` · ${item.nome_episodio}` : ""}`
                      : item.progresso.durata > 0
                        ? `${item.nome_episodio ? `${item.nome_episodio} · ` : ""}${formatLeft(left)} rimanenti`
                        : item.nome_episodio ?? "Riprendi"}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
