// Versioni ridotte delle immagini (API Rust: /api/img/{larghezza}/{percorso}).
// Le card chiedono la misura che serve invece dell'originale: pagine più leggere, soprattutto su telefono.

export type ImgConfig = {
  /** Base pubblica dei file come la restituiscono le API, es. "http://localhost:8080/media/" */
  media: string;
  /** Base pubblica delle versioni ridotte, es. "http://localhost:8080/api/img/" */
  thumbs: string;
};

declare global {
  interface Window {
    __LC_IMG?: ImgConfig;
  }
}

const withSlash = (url: string) => (url.endsWith("/") ? url : `${url}/`);

/** Configurazione lato server (variabili d'ambiente); il browser la riceve da root.tsx. */
export function serverImgConfig(): ImgConfig {
  const api = (process.env.PUBLIC_API_URL || process.env.API_URL || "http://localhost:8080/api").replace(/\/+$/, "");
  return {
    media: withSlash(process.env.MEDIA_URL || `${new URL(api).origin}/media/`),
    thumbs: `${api}/img/`,
  };
}

function config(): ImgConfig | null {
  if (typeof window !== "undefined") return window.__LC_IMG ?? null;
  return serverImgConfig();
}

/** URL della versione larga `width` pixel; le immagini esterne (es. TMDB) restano come sono. */
export function thumb(url: string | null | undefined, width: number): string {
  if (!url) return "";
  const cfg = config();
  if (!cfg || !url.startsWith(cfg.media)) return url;
  return `${cfg.thumbs}${width}/${url.slice(cfg.media.length)}`;
}

/** srcset con più larghezze, per lasciare al browser la scelta in base allo schermo. */
export function thumbSrcSet(url: string | null | undefined, widths: number[]): string | undefined {
  if (!url) return undefined;
  const first = thumb(url, widths[0]);
  if (first === url) return undefined;
  return widths.map((w) => `${thumb(url, w)} ${w}w`).join(", ");
}

/** Se la versione ridotta non si carica, si torna all'originale (una volta sola). */
export function fallbackToOriginal(original: string) {
  return (event: React.SyntheticEvent<HTMLImageElement>) => {
    const img = event.currentTarget;
    if (img.dataset.fallback || !original) return;
    img.dataset.fallback = "1";
    img.removeAttribute("srcset");
    img.src = original;
  };
}
