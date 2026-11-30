import { json } from "@remix-run/node";
import { getFeatured } from "~/utils/homeData.server";

/**
 * Titoli più visti per la ricerca: gli stessi dati (già alleggeriti e in cache) della homepage,
 * richiesti solo quando l'utente apre la ricerca.
 */
export const loader = async () => {
  const items = await getFeatured("visualizzazioni", 5);
  return json(
    {
      items: items.map(({ id, kind, href, title, backdrop, poster, rating, year, genres }) => ({
        id,
        kind,
        href,
        title,
        image: backdrop || poster,
        rating,
        year,
        genres: genres.slice(0, 2),
      })),
    },
    { headers: { "Cache-Control": "public, max-age=300" } },
  );
};
