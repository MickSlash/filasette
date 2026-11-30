import { useEffect, useState, type ReactElement } from "react";
import { Link } from "@remix-run/react";
import { motion } from "framer-motion";
import { ChevronRight, Play, Star } from "lucide-react";
import clsx from "clsx";
import { FloatingPortal, autoUpdate, offset, safePolygon, shift, useFloating, useHover, useInteractions } from "@floating-ui/react";
import { FavoriteButton, WatchLaterButton } from "~/components/detail/DetailActions";
import { WatchedButton } from "~/components/watched/WatchedRing";
import { toggleWatched } from "~/components/watched/toggleWatched";
import { useTitleWatched } from "~/stores/watchedStore";
import { titleFromHref } from "~/utils/watched";
import { useRootUser } from "~/components/detail/hooks";
import type { CardPreviewData } from "~/routes/api.preview";
import { fallbackToOriginal, thumb } from "~/utils/img";
import { KIND_LABEL } from "~/components/home/types";

// Dati delle anteprime già caricati (o in arrivo): ripassare sulla stessa card non rifà la richiesta
const loaded = new Map<string, Promise<CardPreviewData | null>>();

/** Larghezza dell'immagine di sfondo nell'anteprima (versione ridotta) */
const IMAGE_WIDTH = 480;

function loadPreview(href: string) {
  let promise = loaded.get(href);
  if (!promise) {
    promise = fetch(`/api/preview?href=${encodeURIComponent(href)}`)
      .then((res) => (res.ok ? (res.json() as Promise<CardPreviewData>) : null))
      .then((data) => {
        // Lo sfondo si scarica subito, così all'apertura dell'anteprima è già pronto
        if (data?.backdrop) new Image().src = thumb(data.backdrop, IMAGE_WIDTH);
        return data;
      })
      .catch(() => null);
    loaded.set(href, promise);
  }
  return promise;
}

/** Solo con mouse o trackpad: su touch l'anteprima non ha senso (il tocco apre la scheda). */
function useCanHover() {
  const [can, setCan] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(hover: hover) and (pointer: fine)");
    setCan(query.matches);
    const onChange = () => setCan(query.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);
  return can;
}

interface CardPreviewProps {
  href: string;
  title: string;
  /** Immagine da mostrare subito, mentre arrivano i dati */
  poster: string;
  /** La card: riceve ref e gestori del passaggio del mouse */
  children: (props: { ref: (node: HTMLElement | null) => void; hoverProps: Record<string, unknown> }) => ReactElement;
}

/**
 * Anteprima "alla Netflix": dopo un attimo sopra una card si apre un pannello più grande, centrato
 * sulla card, con immagine, informazioni, trama breve e i pulsanti Guarda / Preferiti / Da guardare.
 * Ci si può spostare sul pannello senza che si chiuda.
 */
export default function CardPreview({ href, title, poster, children }: CardPreviewProps) {
  const canHover = useCanHover();
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<CardPreviewData | null>(null);
  const [imageReady, setImageReady] = useState(false);
  const { isLogged } = useRootUser();
  const target = titleFromHref(href);
  const watched = useTitleWatched(href, isLogged && Boolean(target));
  const toggle = () => {
    if (target) toggleWatched({ request: { tipo: target.kind, slug: target.slug, visto: !watched }, label: data?.title || title, href });
  };

  const { refs, floatingStyles, context } = useFloating({
    open,
    onOpenChange: setOpen,
    placement: "top",
    // Il pannello copre la card dall'alto (come se la card si allargasse) e resta nello schermo
    middleware: [offset(({ rects }) => -rects.reference.height * 0.9), shift({ padding: { top: 76, right: 16, bottom: 16, left: 16 }, crossAxis: true })],
    whileElementsMounted: autoUpdate,
  });
  const hover = useHover(context, { enabled: canHover, mouseOnly: true, delay: { open: 450, close: 80 }, handleClose: safePolygon({ buffer: 2 }) });
  const { getReferenceProps, getFloatingProps } = useInteractions([hover]);

  // I dati partono appena il mouse entra nella card (durante l'attesa prima dell'apertura)
  const prefetch = () => {
    if (canHover && !data) loadPreview(href);
  };

  useEffect(() => {
    if (!open || data) return;
    let alive = true;
    loadPreview(href).then((result) => alive && setData(result));
    return () => {
      alive = false;
    };
  }, [open, href, data]);

  // Niente locandina provvisoria: si mostra solo lo sfondo vero, in dissolvenza quando è caricato
  const image = data?.backdrop ?? null;
  useEffect(() => setImageReady(false), [image]);
  const meta = data ? [data.year, data.extra, KIND_LABEL[data.kind]].filter(Boolean) : [];

  return (
    <>
      {children({ ref: refs.setReference, hoverProps: getReferenceProps({ onPointerEnter: prefetch }) })}
      {open && (
        <FloatingPortal>
          <div ref={refs.setFloating} style={floatingStyles} {...getFloatingProps()} className="z-[80]">
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              style={{ transformOrigin: "50% 85%" }}
              className="w-[320px] overflow-hidden rounded-xl border border-white/10 bg-ink-2 shadow-[0_30px_80px_-20px_rgba(0,0,0,1)]"
            >
              <Link to={href} prefetch="intent" tabIndex={-1} className="relative block aspect-video overflow-hidden bg-ink-3">
                {!imageReady && <span aria-hidden className="skeleton absolute inset-0 rounded-none" />}
                {image && (
                  <img
                    key={image}
                    src={thumb(image, IMAGE_WIDTH)}
                    onLoad={() => setImageReady(true)}
                    onError={fallbackToOriginal(image)}
                    alt=""
                    decoding="async"
                    className={clsx("h-full w-full object-cover transition-opacity duration-300", imageReady ? "opacity-100" : "opacity-0")}
                  />
                )}
                <span className="absolute inset-0 bg-gradient-to-t from-ink-2 via-ink-2/10 to-transparent" />
                <span className="absolute inset-x-4 bottom-2 line-clamp-2 font-display text-lg font-semibold leading-tight tracking-[-0.02em] text-white drop-shadow">{data?.title || title}</span>
              </Link>

              <div className="space-y-3 px-4 pb-4 pt-3">
                <div className="flex items-center gap-2">
                  <Link
                    to={data?.watchHref ?? href}
                    prefetch="intent"
                    className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-white text-sm font-semibold text-ink transition hover:bg-white/90"
                  >
                    <Play className="h-4 w-4 fill-current" aria-hidden />
                    Guarda
                  </Link>
                  {isLogged && data && (
                    <>
                      <FavoriteButton kind={data.kind} mediaId={data.id} title={data.title} compact />
                      <WatchLaterButton kind={data.kind} mediaId={data.id} title={data.title} compact />
                      {target && <WatchedButton watched={watched} onToggle={toggle} title={data.title} compact />}
                    </>
                  )}
                  <Link
                    to={href}
                    prefetch="intent"
                    aria-label={`Dettagli di ${title}`}
                    title="Dettagli"
                    className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 text-white/80 transition hover:border-white/30 hover:text-white"
                  >
                    <ChevronRight className="h-[18px] w-[18px]" aria-hidden />
                  </Link>
                </div>

                {data ? (
                  <>
                    <p className="flex flex-wrap items-center gap-x-2 text-[12.5px] tabular-nums text-white/60">
                      {data.rating !== null && (
                        <span className="inline-flex items-center gap-1 font-semibold text-white">
                          <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" aria-hidden />
                          {data.rating.toFixed(1)}
                        </span>
                      )}
                      {meta.map((item, i) => (
                        <span key={i} className={clsx("flex items-center gap-2", (i > 0 || data.rating !== null) && "before:h-[3px] before:w-[3px] before:rounded-full before:bg-white/30")}>
                          {item}
                        </span>
                      ))}
                    </p>
                    {data.genres.length > 0 && <p className="truncate text-[12.5px] text-white/45">{data.genres.join(" · ")}</p>}
                    {data.description && <p className="line-clamp-3 text-[13px] leading-relaxed text-white/70">{data.description}</p>}
                  </>
                ) : (
                  <div aria-hidden className="space-y-2">
                    <span className="block h-3 w-1/2 animate-pulse rounded bg-white/[0.07]" />
                    <span className="block h-3 w-full animate-pulse rounded bg-white/[0.05]" />
                    <span className="block h-3 w-4/5 animate-pulse rounded bg-white/[0.05]" />
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        </FloatingPortal>
      )}
    </>
  );
}
