import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Star } from "lucide-react";
import clsx from "clsx";
import fullHdIcon from "~/assets/img/quality/full-hd.svg";
import hdIcon from "~/assets/img/quality/hd.svg";
import type { DetailMediaKind } from "./types";
import { languageFlag, type LanguageFlagInfo } from "~/components/catalog/LanguageFlag";

// Elementi condivisi tra l'intestazione della pagina di dettaglio e quella della homepage.

/** Icona della qualità video ("FULL HD", "Full-HD", "HD"…); null se non riconosciuta. */
export function qualityIcon(quality: string) {
  const normalized = quality.toUpperCase().replace(/[\s_-]/g, "");
  if (normalized === "FULLHD" || normalized === "FHD" || normalized === "1080P") return { src: fullHdIcon, label: "Full HD" };
  if (normalized === "HD" || normalized === "720P") return { src: hdIcon, label: "HD" };
  return null;
}

const metaItem = "flex items-center gap-3 before:h-[3px] before:w-[3px] before:rounded-full before:bg-white/30 first:before:hidden";

/** Bandiera della lingua con etichetta al passaggio del mouse o al focus da tastiera. */
function LanguageFlag({ flag }: { flag: LanguageFlagInfo }) {
  const { label } = flag;

  return (
    <li className={metaItem}>
      <span className="group/flag relative inline-flex">
        <span
          role="img"
          tabIndex={0}
          aria-label={label}
          className="inline-flex rounded-[3px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 focus-visible:ring-offset-2 focus-visible:ring-offset-ink"
        >
          <img
            src={`/flags/${flag.code}.svg`}
            alt=""
            className="h-5 w-[30px] rounded-[3px] object-cover shadow-md ring-1 ring-white/20"
          />
        </span>
        <span
          aria-hidden
          className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-2 -translate-x-1/2 translate-y-1 whitespace-nowrap rounded-lg bg-ink-3 px-2.5 py-1.5 text-xs font-medium text-white opacity-0 shadow-xl ring-1 ring-white/10 transition duration-150 group-focus-within/flag:translate-y-0 group-focus-within/flag:opacity-100 group-hover/flag:translate-y-0 group-hover/flag:opacity-100 motion-reduce:transition-none"
        >
          {label}
        </span>
      </span>
    </li>
  );
}

interface MediaMetaRowProps {
  kind: DetailMediaKind;
  rating?: number | null;
  /** Voci testuali in ordine (anno, stagioni o durata…) */
  items: (string | null | undefined)[];
  language?: string | null;
  quality?: string | null;
  ageRating?: string | null;
  className?: string;
}

/** Riga di informazioni: ★ voto · anno · … · bandiera/lingua · qualità · età */
export function MediaMetaRow({ kind, rating, items, language, quality, ageRating, className }: MediaMetaRowProps) {
  // Lingua come bandiera (🇮🇹 doppiato, 🇯🇵 anime sottotitolato); come testo solo se non c'è una bandiera adatta
  const flag = languageFlag(language, kind);
  const text = [...items, flag ? null : language].filter((item): item is string => Boolean(item));
  const qualityImg = quality ? qualityIcon(quality) : null;
  const badges = [ageRating, qualityImg ? null : quality].filter((item): item is string => Boolean(item));

  return (
    <ul className={clsx("flex flex-wrap items-center gap-x-3 gap-y-2 text-sm tabular-nums text-white/70 sm:text-[15px]", className)} aria-label="Informazioni">
      {rating ? (
        <li className="flex items-center gap-1.5 font-semibold text-white">
          <Star className="h-4 w-4 fill-amber-400 text-amber-400" aria-hidden />
          <span>
            {rating.toFixed(1)}
            <span className="sr-only"> su 10</span>
          </span>
        </li>
      ) : null}
      {text.map((item) => (
        <li key={item} className={metaItem}>
          {item}
        </li>
      ))}
      {flag && <LanguageFlag flag={flag} />}
      {qualityImg && (
        <li className={metaItem}>
          <img src={qualityImg.src} alt={qualityImg.label} title={qualityImg.label} className="h-5 w-auto" />
        </li>
      )}
      {badges.map((badge) => (
        <li key={badge} className={metaItem}>
          <span className="inline-flex h-5 items-center rounded-[4px] border border-white/25 px-1.5 text-[11px] font-semibold uppercase leading-none tracking-wider text-white/75">
            {badge}
          </span>
        </li>
      ))}
    </ul>
  );
}

const SEPARATORS = [": ", " - ", " – ", " — "];

/** Divide "Titolo: Sottotitolo" in due righe per un'impaginazione da locandina. */
function splitTitle(title: string) {
  for (const sep of SEPARATORS) {
    const index = title.indexOf(sep);
    if (index >= 3 && index < title.length - sep.length - 1) {
      return { main: title.slice(0, index).trim(), sub: title.slice(index + sep.length).trim() };
    }
  }
  return { main: title.trim(), sub: null };
}

interface TitleLogoProps {
  title: string;
  logo?: string | null;
  as?: "h1" | "h2";
  id?: string;
  /** Corpo più contenuto (es. intestazione della homepage) */
  compact?: boolean;
}

/** Logo originale del titolo; se manca o non si carica, titolo tipografico (Inter Tight, lettere strette). */
export function TitleLogo({ title, logo, as: Tag = "h1", id, compact = false }: TitleLogoProps) {
  const [failed, setFailed] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => setFailed(false), [logo]);

  // Un errore di caricamento avvenuto prima dell'hydration non fa scattare onError
  useEffect(() => {
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth === 0) setFailed(true);
  }, [logo]);

  if (logo && !failed) {
    return (
      <Tag id={id} className="m-0">
        <img
          ref={imgRef}
          src={logo}
          alt={title}
          decoding="async"
          onError={() => setFailed(true)}
          className={clsx(
            "block h-auto w-auto object-contain object-left drop-shadow-[0_10px_30px_rgba(0,0,0,0.65)]",
            compact
              ? "max-h-[80px] max-w-[min(72vw,360px)] sm:max-h-[110px] sm:max-w-[420px] lg:max-h-[130px] lg:max-w-[480px]"
              : "max-h-[92px] max-w-[min(78vw,420px)] sm:max-h-[130px] sm:max-w-[480px] lg:max-h-[160px] lg:max-w-[560px]",
          )}
        />
      </Tag>
    );
  }

  const { main, sub } = splitTitle(title);
  // I titoli lunghi usano un corpo più piccolo per restare su due-tre righe (in maiuscolo prima)
  const long = main.length > (compact ? 24 : 20);

  return (
    <Tag id={id} lang="it" className="m-0 font-display text-white [text-shadow:0_6px_40px_rgba(0,0,0,0.5)]">
      <span
        className={clsx(
          "block text-balance break-words leading-[0.95] [hyphens:auto]",
          // Scheda del titolo (h1): maiuscolo, come una locandina; homepage: maiuscole e minuscole
          compact
            ? clsx("font-semibold tracking-[-0.035em]", long ? "text-[clamp(2rem,4.6vw,3.4rem)]" : "text-[clamp(2.5rem,6vw,4.75rem)]")
            : clsx("font-bold uppercase tracking-[-0.015em]", long ? "text-[clamp(1.9rem,4.8vw,3.6rem)]" : "text-[clamp(2.4rem,6.4vw,5rem)]"),
        )}
      >
        {main}
      </span>
      {sub && (
        <span className={clsx("mt-3 block text-balance text-[clamp(1rem,2vw,1.45rem)] font-medium text-white/65", compact ? "tracking-[-0.01em]" : "uppercase tracking-[0.06em]")}>
          {sub}
        </span>
      )}
    </Tag>
  );
}

/** Gradienti dell'intestazione: leggibilità del testo e raccordo col contenuto sottostante. */
export function HeroGradients() {
  return (
    <>
      <div className="absolute inset-x-0 top-0 h-36 bg-gradient-to-b from-black/70 to-transparent" />
      <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/45 to-transparent lg:via-ink/25" />
      <div className="absolute inset-y-0 left-0 hidden w-[72%] bg-gradient-to-r from-ink via-ink/75 to-transparent lg:block" />
      <div className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-ink to-transparent" />
    </>
  );
}

/** Ingresso in dissolvenza dal basso, in CSS: parte anche prima dell'hydration. */
export function Reveal({ delay, children, className }: { delay: number; children: ReactNode; className?: string }) {
  return (
    <div
      className={clsx("animate-detail-fade-up motion-reduce:animate-none", className)}
      style={{ animationDelay: `${delay}ms` } as CSSProperties}
    >
      {children}
    </div>
  );
}
