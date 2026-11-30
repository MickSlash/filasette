import { apiFetch } from "~/utils/lcApi.server";

/** Poster di film e anime per gli sfondi decorativi (vuoto se le API non rispondono). */
export async function getBackdropPosters(limit = 24): Promise<string[]> {
  const load = async (type: string) => {
    try {
      const response = await apiFetch(`media_poster/?media_type=${type}`, { timeoutMs: 4000 });
      if (!response.ok) return [];
      const data = (await response.json()) as { poster_urls?: unknown };
      return Array.isArray(data.poster_urls) ? data.poster_urls.filter((u): u is string => typeof u === "string") : [];
    } catch {
      return [];
    }
  };
  const [film, anime] = await Promise.all([load("film"), load("anime")]);
  // Alterna film e anime per un mosaico più vario
  const mixed: string[] = [];
  for (let i = 0; mixed.length < limit && (i < film.length || i < anime.length); i++) {
    if (film[i]) mixed.push(film[i]);
    if (anime[i]) mixed.push(anime[i]);
  }
  return mixed.slice(0, limit);
}
