// Tipi delle risposte di /admin/tmdb (proxy delle API TMDB del backend). Condiviso tra server e browser.

export type TmdbResult = {
  tmdb_id: number;
  titolo: string;
  titolo_originale: string | null;
  anno: string | null;
  poster: string | null;
  descrizione: string;
  animazione: boolean;
};

export type TmdbImage = { url: string; anteprima: string };

export type TmdbPrefill = {
  tmdb_id: number;
  /** Titoli già nel catalogo con lo stesso nome (possibili doppioni) */
  esistenti: { id: number; titolo: string; absolute_url: string; bozza: boolean }[];
  titolo: string;
  descrizione: string;
  voto: number | null;
  data_uscita: string | null;
  durata: string | null;
  eta_consigliata: string | null;
  trailer: string | null;
  generi: { id: number; genere: string }[];
  generi_tmdb: string[];
  poster: TmdbImage | null;
  /** Poster disponibili su TMDB (il primo è `poster`), anteprime piccole */
  posters?: TmdbImage[];
  background: TmdbImage | null;
  logo: TmdbImage | null;
  screenshots: TmdbImage[];
  stagioni: { numero: number; nome: string; episodi: number }[];
};

export type TmdbEpisode = { numero: number; nome: string; miniatura: TmdbImage | null };

/** Episodio da importare (da TMDB). */
export type ImportedEpisode = { numero: number; nome: string; miniatura?: string | null };

/** Link di un episodio da un modello con {n}, {nn} o {nnn} (numero con zeri davanti). */
export function linkFromPattern(pattern: string, numero: number) {
  return pattern
    .replace(/\{nnn\}/g, String(numero).padStart(3, "0"))
    .replace(/\{nn\}/g, String(numero).padStart(2, "0"))
    .replace(/\{n\}/g, String(numero));
}
