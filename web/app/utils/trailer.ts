// Segnaposto usato dal backend per i titoli senza trailer (risponde 404)
const PLACEHOLDER = /\/TRAILER\/ggg\.m3u8$/i;

/** URL del trailer pronto all'uso, oppure null se manca o è il segnaposto. */
export function normalizeTrailer(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const url = value.trim();
  if (PLACEHOLDER.test(url)) return null;
  return url;
}
