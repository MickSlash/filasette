// Risposte di /api/admin/stats/ e /api/admin/stats/live/

export type DayPoint = { giorno: string; valore: number };

export type Overview = {
  utenti: { totali: number; staff: number; attivi_24h: number; attivi_7g: number; sospesi: number; nuovi_per_giorno: DayPoint[] };
  commenti: { totali: number; per_giorno: DayPoint[] };
  catalogo: { tipo: "film" | "anime" | "serietv"; pubblicati: number; bozze: number; episodi: number; visualizzazioni_storiche: number }[];
  link_video: number;
  liste: { preferiti: number; da_guardare: number; amicizie: number };
  visite: { giorno: string; visite: number; visitatori: number }[];
  pagine_top: { percorso: string; visite: number; titolo: string | null; immagine: string | null; tipo: string | null }[];
  piu_commentati: { tipo: string; titolo: string; url: string; immagine: string | null; commenti: number }[];
  ultimi_iscritti: { user: string; avatar: string | null; iscritto: string; staff: boolean }[];
  ultimi_commenti: { id: number; tipo: string; titolo: string; url: string; testo: string; data: string; user: string }[];
  database: { dimensione: number; versione: string };
  generato: string;
};

export type Sample = { t: number; cpu: number; cpu_processo: number; ram_usata: number; ram_totale: number; ram_processo: number };
export type Minute = { t: number; richieste: number; errori: number; latenza_ms: number };

export type Live = {
  server: { sistema: string; host: string; cpu_modello: string; cpu_core: number; avvio_sistema_secs: number; disco_totale: number; disco_libero: number };
  campioni: Sample[];
  traffico: { richieste_totali: number; errori_totali: number; latenza_media_ms: number; latenza_p95_ms: number; avviato_da_secs: number; minuti: Minute[] };
  postgres: { connessioni: number; inattive: number };
  redis: { versione: string | null; memoria: number | null; chiavi: number; hit_rate: number | null; client: number | null };
  oggi: { visite: number; visitatori: number };
};

export function formatBytes(bytes: number | null | undefined) {
  if (!bytes && bytes !== 0) return "—";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i++;
  }
  return `${value >= 100 || i === 0 ? Math.round(value) : value.toFixed(1)} ${units[i]}`;
}

export function formatDuration(secs: number) {
  const d = Math.floor(secs / 86400);
  const h = Math.floor((secs % 86400) / 3600);
  const m = Math.floor((secs % 3600) / 60);
  if (d > 0) return `${d} g ${h} h`;
  if (h > 0) return `${h} h ${m} min`;
  return `${m} min ${Math.floor(secs % 60)} s`;
}

export const numberFormat = new Intl.NumberFormat("it-IT");

/** Variazione % degli ultimi 7 giorni rispetto ai 7 precedenti (null se non calcolabile). */
export function weekDelta(values: number[]) {
  if (values.length < 14) return null;
  const last = values.slice(-7).reduce((a, b) => a + b, 0);
  const prev = values.slice(-14, -7).reduce((a, b) => a + b, 0);
  if (prev === 0) return last > 0 ? 100 : null;
  return Math.round(((last - prev) / prev) * 100);
}
