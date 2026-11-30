// Temi del profilo (stessi nomi salvati da Django in `colore_tema`).

export type ThemeEffect = "stelle" | "sakura" | "neve" | "braci" | "aurora" | "scintille";

export type ProfileTheme = {
  label: string;
  /** Sfumatura della scheda di scelta e della tinta sulla copertina */
  gradient: string;
  /** Colore principale (titoli delle sezioni, pulsanti, alone dell'avatar) */
  accent: string;
  /** Secondo colore delle sfumature */
  accent2: string;
  /** Animazione sulla copertina */
  effect: ThemeEffect;
};

// I primi tre nomi sono quelli salvati da Django in `colore_tema`; gli altri sono nuovi.
// L'elenco dei nomi validi è anche nel backend (src/community/social.rs, THEMES).
export const PROFILE_THEMES: Record<string, ProfileTheme> = {
  DeathStar: { label: "Morte Nera", gradient: "linear-gradient(135deg, #414345, #232526)", accent: "#8b93ff", accent2: "#64748b", effect: "stelle" },
  NightMidnight: { label: "Mezzanotte", gradient: "linear-gradient(135deg, #24243e, #302b63, #0f0c29)", accent: "#8b7cff", accent2: "#312e81", effect: "stelle" },
  DefaultTheme: { label: "Oceano", gradient: "linear-gradient(135deg, #295270, #534176)", accent: "#38bdf8", accent2: "#7c3aed", effect: "aurora" },
  Sakura: { label: "Sakura", gradient: "linear-gradient(135deg, #f9a8d4, #9d174d)", accent: "#f472b6", accent2: "#fb7185", effect: "sakura" },
  Inferno: { label: "Inferno", gradient: "linear-gradient(135deg, #f97316, #7f1d1d)", accent: "#fb923c", accent2: "#dc2626", effect: "braci" },
  Glaciale: { label: "Glaciale", gradient: "linear-gradient(135deg, #e0f2fe, #0c4a6e)", accent: "#7dd3fc", accent2: "#a5b4fc", effect: "neve" },
  Neon: { label: "Neon", gradient: "linear-gradient(135deg, #22d3ee, #a21caf)", accent: "#e879f9", accent2: "#22d3ee", effect: "aurora" },
  Oro: { label: "Oro", gradient: "linear-gradient(135deg, #fde68a, #92400e)", accent: "#fbbf24", accent2: "#f59e0b", effect: "scintille" },
};

/** Tema dei nuovi profili, l'unico disponibile senza Premium (gli altri: 403 dalle API). */
export const DEFAULT_THEME = "DeathStar";

export function getTheme(name: string | null | undefined): ProfileTheme {
  return PROFILE_THEMES[name ?? ""] ?? PROFILE_THEMES[DEFAULT_THEME];
}

export function themeGradient(name: string | null | undefined) {
  return getTheme(name).gradient;
}

/** "#rrggbb" + alfa → "rgba(...)" */
export function withAlpha(hex: string, alpha: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}
