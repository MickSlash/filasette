import { useState, type ReactNode } from "react";

// Tag supportati nei commenti:
//   [img]https://…[/img]         immagine (solo https)
//   [spoiler]testo[/spoiler]     testo oscurato: si legge passandoci sopra, toccandolo o con la tastiera
const TOKEN = /(\[img\][\s\S]*?\[\/img\]|\[spoiler\][\s\S]*?\[\/spoiler\])/gi;
const IMG = /^\[img\]([\s\S]*?)\[\/img\]$/i;
const SPOILER = /^\[spoiler\]([\s\S]*?)\[\/spoiler\]$/i;

interface ParseOptions {
  /** Anteprime compatte (es. homepage): le immagini diventano miniature nel testo */
  compact?: boolean;
}

/** Testo nascosto finché l'utente non lo rivela (hover, tocco, Invio/Spazio). */
function Spoiler({ children }: { children: ReactNode }) {
  const [revealed, setRevealed] = useState(false);
  return (
    <span
      role="button"
      tabIndex={0}
      aria-pressed={revealed}
      aria-label={revealed ? undefined : "Spoiler nascosto: premi per mostrarlo"}
      title={revealed ? undefined : "Spoiler: passa sopra o tocca per leggere"}
      onClick={(event) => {
        // Dentro una card cliccabile lo spoiler non deve aprire nient'altro
        event.preventDefault();
        event.stopPropagation();
        setRevealed((value) => !value);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          setRevealed((value) => !value);
        }
      }}
      className={`group/spoiler relative cursor-pointer rounded-md px-1 align-baseline outline-none ring-primary/70 transition-colors focus-visible:ring-2 ${
        revealed ? "bg-white/[0.08]" : "bg-white/[0.12] hover:bg-white/[0.08]"
      }`}
    >
      <span
        aria-hidden={!revealed}
        className={`transition-[filter,opacity] duration-200 motion-reduce:transition-none ${
          revealed ? "" : "select-none opacity-60 blur-[6px] group-hover/spoiler:opacity-100 group-hover/spoiler:blur-0"
        }`}
      >
        {children}
      </span>
    </span>
  );
}

function renderImage(url: string, key: string, compact?: boolean) {
  const src = url.trim();
  // Solo immagini https (in sviluppo anche quelle servite in locale dalle API):
  // niente contenuti misti né indirizzi non validi.
  // no-referrer: siti come Fandom (wikia) bloccano le immagini richieste da altri domini.
  if (!/^https:\/\//i.test(src) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//i.test(src)) return null;
  // Anteprime compatte: miniatura nel testo (l'immagine intera si vede nella pagina del titolo).
  // Niente loading="lazy": sono piccole e così sono già pronte mentre la marquee scorre.
  if (compact) {
    return (
      <img
        key={key}
        src={src}
        alt="Immagine nel commento"
        referrerPolicy="no-referrer"
        className="mx-1 inline-block h-9 w-12 max-w-none rounded-md border border-white/15 bg-black/30 object-cover align-middle"
        decoding="async"
      />
    );
  }
  return (
    <img
      key={key}
      src={src}
      alt="Immagine nel commento"
      referrerPolicy="no-referrer"
      className="my-3 max-h-[350px] max-w-full rounded-xl border border-white/10 bg-black/20 object-contain shadow-lg"
      loading="lazy"
    />
  );
}

function parse(text: string, options: ParseOptions, keyPrefix = ""): ReactNode[] {
  return text.split(TOKEN).map((part, index) => {
    const key = `${keyPrefix}${index}`;
    const img = part.match(IMG);
    if (img) return renderImage(img[1], key, options.compact);
    const spoiler = part.match(SPOILER);
    if (spoiler) {
      // Nelle anteprime compatte lo spoiler resta coperto (si legge nella pagina del titolo)
      if (options.compact) {
        return (
          <span key={key} className="rounded bg-white/10 px-1.5 italic text-white/55">
            spoiler nascosto
          </span>
        );
      }
      // Dentro lo spoiler possono esserci anche immagini
      return <Spoiler key={key}>{parse(spoiler[1], options, `${key}-`)}</Spoiler>;
    }
    // Preserva gli a capo
    return part ? (
      <span key={key} className="whitespace-pre-wrap">
        {part}
      </span>
    ) : null;
  });
}

export const parseCommentText = (text: string, options: ParseOptions = {}) => {
  if (!text) return null;
  return parse(text, options);
};
