import { useEffect, useRef, useState } from "react";
import { Link } from "@remix-run/react";
import { Star } from "lucide-react";
import clsx from "clsx";
import type HlsType from "hls.js";
import SectionHeader, { HOME_CONTAINER } from "~/components/home/SectionHeader";
import { KIND_LABEL, type HomeFeaturedItem } from "~/components/home/types";
import { YouTubeEmbed, youtubeId } from "~/utils/youtube";
import { fallbackToOriginal, thumb, thumbSrcSet } from "~/utils/img";

// Breve attesa: evita di scaricare trailer quando il mouse attraversa la riga di passaggio
const HOVER_DELAY_MS = 150;

/** L'anteprima parte con un mouse vero (non al tocco) e mai con "risparmio dati". */
function canPreview() {
  if (typeof window === "undefined") return false;
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return (
    window.matchMedia("(hover: hover) and (pointer: fine)").matches && !connection?.saveData
  );
}

/**
 * Anteprima del trailer: esiste solo mentre il puntatore resta sulla card.
 * hls.js viene caricato al primo utilizzo e distrutto quando l'anteprima si chiude.
 */
function TrailerPreview({ src }: { src: string }) {
  const id = youtubeId(src);
  if (id) {
    return (
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <YouTubeEmbed id={id} title="Anteprima del trailer" autoPlay muted controls={false} />
      </div>
    );
  }
  return <HlsPreview src={src} />;
}

function HlsPreview({ src }: { src: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let hls: HlsType | null = null;
    let cancelled = false;

    const start = () => video.play().catch(() => {});

    // hls.js prima di tutto: le versioni recenti di Chrome dichiarano di supportare HLS
    // nativamente ma non riproducono questi trailer. Il nativo resta per Safari/iOS.
    import("hls.js")
      .then(({ default: Hls }) => {
        if (cancelled) return;
        if (Hls.isSupported()) {
          hls = new Hls({ maxBufferLength: 8, maxMaxBufferLength: 12, capLevelToPlayerSize: true });
          hls.on(Hls.Events.MANIFEST_PARSED, start);
          hls.on(Hls.Events.ERROR, (_event, data) => {
            if (data.fatal) hls?.destroy();
          });
          hls.loadSource(src);
          hls.attachMedia(video);
        } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
          video.src = src;
          start();
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      hls?.destroy();
      video.pause();
      video.removeAttribute("src");
      video.load();
    };
  }, [src]);

  return (
    <video
      ref={videoRef}
      muted
      loop
      playsInline
      preload="none"
      aria-hidden
      onPlaying={() => setPlaying(true)}
      className={clsx(
        "absolute inset-0 h-full w-full object-cover transition-opacity duration-300",
        playing ? "opacity-100" : "opacity-0",
      )}
    />
  );
}

function ReleaseCard({ item }: { item: HomeFeaturedItem }) {
  const [preview, setPreview] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => () => clearTimeout(timer.current), []);

  const onEnter = () => {
    if (!item.trailer || !canPreview()) return;
    timer.current = setTimeout(() => setPreview(true), HOVER_DELAY_MS);
  };
  const onLeave = () => {
    clearTimeout(timer.current);
    setPreview(false);
  };

  const meta = [KIND_LABEL[item.kind], item.year, ...item.genres.slice(0, 2)].filter(Boolean);

  return (
    <Link
      to={item.href}
      prefetch="intent"
      onPointerEnter={(event) => event.pointerType === "mouse" && onEnter()}
      onPointerLeave={onLeave}
      className="group relative block aspect-video overflow-hidden rounded-2xl bg-ink-3 ring-1 ring-white/10 transition duration-300 hover:ring-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
    >
      <img
        src={thumb(item.backdrop || item.poster, 720)}
        srcSet={thumbSrcSet(item.backdrop || item.poster, [480, 720, 1080])}
        sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 92vw"
        onError={fallbackToOriginal(item.backdrop || item.poster)}
        alt=""
        loading="lazy"
        decoding="async"
        className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
      />
      {preview && item.trailer && <TrailerPreview src={item.trailer} />}
      {/* Sfumatura solo nella parte bassa, per il titolo: il resto del trailer resta pulito */}
      <div className="absolute inset-x-0 bottom-0 h-3/5 bg-gradient-to-t from-ink via-ink/50 to-transparent" />

      <div className="absolute inset-x-0 bottom-0 p-4 sm:p-6 lg:p-7">
        <h3 className="line-clamp-2 font-display text-xl font-semibold leading-tight tracking-[-0.025em] text-white drop-shadow sm:text-2xl lg:text-[1.9rem]">
          {item.title}
        </h3>
        <p className="mt-2 flex flex-wrap items-center gap-x-2 text-[13px] text-white/70 sm:text-sm">
          {item.rating !== null && (
            <span className="inline-flex items-center gap-1 font-semibold text-white">
              <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" aria-hidden />
              <span className="sr-only">Voto </span>
              {item.rating.toFixed(1)}
            </span>
          )}
          {meta.map((value, i) => (
            <span key={i} className="inline-flex items-center gap-2 before:h-1 before:w-1 before:rounded-full before:bg-white/35 first:before:hidden">
              {value}
            </span>
          ))}
        </p>
      </div>
    </Link>
  );
}

/** "Ultimi arrivi": card 16:9 grandi, 2 per riga, con anteprima del trailer al passaggio del mouse. */
export default function LatestReleases({ items }: { items: HomeFeaturedItem[] }) {
  if (!items.length) return null;
  return (
    <section aria-labelledby="ultimi-arrivi-title" className={HOME_CONTAINER}>
      <SectionHeader
        id="ultimi-arrivi"
        title="Ultimi arrivi"
        description="Gli ultimi titoli aggiunti al catalogo."
      />
      <ul className="mt-6 grid gap-5 md:grid-cols-2 lg:gap-6">
        {items.map((item) => (
          <li key={item.id}>
            <ReleaseCard item={item} />
          </li>
        ))}
      </ul>
    </section>
  );
}
