import { useEffect, useRef, useState } from "react";
import clsx from "clsx";

/**
 * Sfondo animato del profilo (video scelto dall'utente per i suoi commenti): viene caricato
 * e riprodotto solo mentre la card è visibile, mai con "riduci movimento" o "risparmio dati".
 * In quei casi resta l'immagine `poster` (di solito lo sfondo statico del profilo).
 */
export default function AnimatedBackground({
  src,
  className,
  overlay = true,
  poster,
}: {
  src: string;
  poster?: string | null;
  className?: string;
  /** Velo scuro uniforme sul video (spegnerlo se si usano sfumature proprie) */
  overlay?: boolean;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [active, setActive] = useState(false);

  useEffect(() => {
    const video = ref.current;
    const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    if (!video || saveData || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const observer = new IntersectionObserver(([entry]) => setActive(entry.isIntersecting), { threshold: 0.1, rootMargin: "50px" });
    observer.observe(video);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    if (active) {
      if (!video.getAttribute("src")) video.src = src;
      video.play().catch(() => {});
    } else {
      video.pause();
    }
  }, [active, src]);

  return (
    <div className={clsx("pointer-events-none absolute inset-0 z-0 transition-opacity duration-500", className ?? "opacity-25 group-hover:opacity-40")}>
      <video ref={ref} muted loop playsInline preload="none" poster={poster ?? undefined} aria-hidden className="h-full w-full object-cover" />
      {overlay && <div className="absolute inset-0 bg-gradient-to-br from-black/70 via-black/50 to-black/70" />}
    </div>
  );
}
