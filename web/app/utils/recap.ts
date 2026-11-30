import type { ProfileCard } from "~/components/profile/ProfileMediaSection";

/** Riepilogo dell'anno (`/api/riepilogo/{anno}/`). */
export type Recap = {
  anno: number;
  /** "storico": il 2026, con tutto quello che c'è da sempre e senza i mesi */
  modalita: "storico" | "anno";
  vuoto: boolean;
  ore: number;
  minuti: number;
  film: number;
  episodi: number;
  titoli: number;
  ripartizione: { film: number; serietv: number; anime: number };
  generi: { nome: string; percentuale: number }[];
  top: (ProfileCard & { tipo: ProfileCard["kind"]; ore: number; minuti: number; episodi: number })[];
  /** Locandine dei titoli guardati (i più guardati prima), per la parete d'apertura */
  locandine?: string[];
  mese_top: { mese: number; ore: number } | null;
  mesi: { mese: number; ore: number }[];
  commenti: number;
  badge: { badge: string; livello: number }[];
  pubblico: boolean;
  mio: boolean;
  utente: { user: string; immagine_profilo?: string | null };
};

export const FIRST_RECAP_YEAR = 2026;

/** Anno da mostrare di base: a gennaio ancora quello appena finito. */
export function defaultRecapYear(now = new Date()) {
  const year = now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();
  return Math.max(FIRST_RECAP_YEAR, year);
}

/** Il riepilogo si mette in evidenza da dicembre a gennaio. */
export function recapSeason(now = new Date()) {
  return now.getMonth() === 11 || now.getMonth() === 0;
}

export const MONTHS = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];

/** "18 min" sotto l'ora, altrimenti "2,5 ore". */
export function watchTime(ore: number, minuti: number) {
  return minuti < 60 ? `${minuti} min` : `${new Intl.NumberFormat("it-IT", { maximumFractionDigits: 1 }).format(ore)} ore`;
}
