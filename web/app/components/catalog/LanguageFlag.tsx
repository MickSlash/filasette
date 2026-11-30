type Kind = "anime" | "film" | "serietv";

export interface LanguageFlagInfo {
  code: "it" | "jp";
  label: string;
}

/**
 * Bandiera della lingua per tutto il sito:
 * - doppiato in italiano → 🇮🇹 (anime, film e serie TV);
 * - anime sottotitolato → 🇯🇵 (lingua originale giapponese);
 * - film/serie sottotitolati → nessuna bandiera: la lingua originale non è nota, resta il testo "SUB-ITA".
 */
export function languageFlag(language?: string | null, kind?: Kind | null): LanguageFlagInfo | null {
  if (!language?.trim()) return null;
  const sub = language.toUpperCase().includes("SUB");
  if (!sub) return { code: "it", label: "Doppiato in italiano" };
  if (kind === "anime") return { code: "jp", label: "Sottotitolato in italiano" };
  return null;
}

/** Tipo del titolo ricavato dal link ("/film/…" → "film") */
export function kindFromHref(href: string): Kind | null {
  return (href.match(/^\/(anime|film|serietv)\//)?.[1] as Kind | undefined) ?? null;
}

/** Bandiera nell'angolo in alto a destra delle locandine */
export function CardFlag({ language, kind }: { language?: string | null; kind?: Kind | null }) {
  const flag = languageFlag(language, kind);
  if (!flag) return null;
  return (
    <img
      src={`/flags/${flag.code}.svg`}
      alt={flag.label}
      title={flag.label}
      loading="lazy"
      className="absolute right-2 top-2 h-4 w-6 rounded-[3px] object-cover shadow-md ring-1 ring-black/40"
    />
  );
}
