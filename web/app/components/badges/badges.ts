import { CalendarHeart, Clapperboard, FlaskConical, MessageSquareText, ShieldCheck, Sparkles, Tv, Users, type LucideIcon } from "lucide-react";

/** Livelli dei badge a famiglie, dal più basso. */
export const TIER_NAMES = ["Bronzo", "Argento", "Oro", "Platino"] as const;

export type BadgeTone = "bronzo" | "argento" | "oro" | "platino" | "speciale" | "bloccato";

const META: Record<string, { name: string; icon: LucideIcon }> = {
  commentatore: { name: "Commentatore", icon: MessageSquareText },
  cinefilo: { name: "Cinefilo", icon: Clapperboard },
  maratoneta: { name: "Maratoneta", icon: Tv },
  socievole: { name: "Socievole", icon: Users },
  veterano: { name: "Veterano", icon: CalendarHeart },
  fondatore: { name: "Fondatore", icon: Sparkles },
  beta: { name: "Beta tester", icon: FlaskConical },
  staff: { name: "Staff", icon: ShieldCheck },
};

/** Badge speciali che lo staff assegna a mano. */
export const ASSIGNABLE_SPECIALS = ["fondatore", "beta"] as const;

export type BadgeInfo = {
  key: string;
  name: string;
  /** 1-4 per i badge a livelli, 0 per gli speciali. */
  tier: number;
  /** Es. "Commentatore oro" */
  label: string;
  icon: LucideIcon;
  tone: BadgeTone;
};

export function toneFor(tier: number): BadgeTone {
  return tier === 0 ? "speciale" : (["bronzo", "argento", "oro", "platino"] as const)[Math.min(4, Math.max(1, tier)) - 1];
}

/** Badge da `famiglia` + livello, o dalla chiave dei commenti (`famiglia:livello` o speciale). */
export function badgeInfo(key: string | null | undefined, tierOverride?: number): BadgeInfo | null {
  if (!key) return null;
  const [base, level] = key.split(":");
  const meta = META[base];
  if (!meta) return null;
  const tier = tierOverride ?? (level ? Number(level) || 0 : 0);
  return {
    key: base,
    name: meta.name,
    tier,
    label: tier > 0 ? `${meta.name} ${TIER_NAMES[tier - 1].toLowerCase()}` : meta.name,
    icon: meta.icon,
    tone: toneFor(tier),
  };
}

export function badgeIcon(key: string): LucideIcon {
  return META[key]?.icon ?? Sparkles;
}

// Tipi delle risposte delle API

export type BadgeFamily = {
  chiave: string;
  nome: string;
  livello: number;
  livello_nome: string | null;
  valore: number;
  soglie: [number, number, number, number];
  unita: [string, string];
  ottenuto: string | null;
};

export type BadgeSpecial = { chiave: string; nome: string; descrizione: string; ottenuto: string };

export type BadgeBoardData = {
  famiglie: BadgeFamily[];
  speciali: BadgeSpecial[];
  vetrina: string | null;
  scelta: string | null;
  sfondo_video: boolean;
};

export type NewBadge = { chiave: string; nome: string; livello: number; livello_nome: string | null };

const SPECIAL_ORDER = ["fondatore", "beta", "staff"];

/** Badge che il sito mette in vetrina se l'utente non ne sceglie uno (come nelle API): prima gli speciali, poi il livello più alto. */
export function automaticBadge(board: Pick<BadgeBoardData, "famiglie" | "speciali">): string | null {
  const special = SPECIAL_ORDER.find((key) => board.speciali.some((s) => s.chiave === key));
  if (special) return special;
  let best: BadgeFamily | null = null;
  for (const family of board.famiglie) {
    if (family.livello > 0 && (!best || family.livello > best.livello)) best = family;
  }
  return best ? `${best.chiave}:${best.livello}` : null;
}
