import { Link } from "@remix-run/react";

function genreLinkLabel(type: string, genre: string) {
  const what = type === "SerieTV" ? "le serie TV" : type === "Film" ? "i film" : "gli anime";
  return `Esplora ${what} del genere ${genre}`;
}

/** Generi del titolo: pillole che portano al catalogo filtrato per genere. */
function CardGenres({ type, genres }: { type: string; genres: string[] }) {
  if (genres.length === 0) return null;

  return (
    <ul className="mt-6 flex flex-wrap gap-2.5">
      {genres.map((genre) => (
        <li key={genre}>
          <Link
            to={`/${type.toLowerCase()}?generi=${encodeURIComponent(genre)}`}
            prefetch="intent"
            aria-label={genreLinkLabel(type, genre)}
            className="inline-flex h-11 items-center rounded-full bg-white/[0.06] px-5 text-sm font-semibold text-white/85 ring-1 ring-inset ring-white/10 transition-colors hover:bg-white/[0.12] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
          >
            {genre}
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default CardGenres;
