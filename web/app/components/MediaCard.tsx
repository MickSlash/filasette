import { AnimeResult } from "~/types/anime";
import { SerieResult } from "~/types/serietv";
import { Link } from "@remix-run/react";
import { Star } from "lucide-react";
import { FilmResult } from "~/types/film";
import { memo } from "react";

interface Prop {
  type: "anime" | "serietv" | "film";
  result: AnimeResult | SerieResult | FilmResult;
  index?: number;
}

const MediaCard = memo(function MediaCard({ result, type }: Prop) {
  return (
    <div className="max-w-sm rounded relative w-full">
      <div className="relative w-full aspect-[2/3] cursor-pointer overflow-hidden group">
        <Link className="absolute inset-0" prefetch="intent" to={`/${type}/${result.slug}`}>
          <img
            src={result.immagine_poster}
            alt={result.titolo}
            className="rounded-xl object-cover w-full h-full"
            loading="lazy"
          />
          {/* Effetto reflection */}
          <div className="keyvisual-reflection" />
        </Link>
      </div>
      <div className="py-4 flex flex-col gap-3">
        <h2 className="font-bold text-white text-xl line-clamp-1 w-full">
          {result.titolo}
        </h2>
        <div className="flex gap-4 items-center">
          <div className="flex flex-row gap-2 items-center">
            <Star fill="#FFAD49" className="w-4 h-4 text-[#FFAD49]" />
            <p className="text-lg font-bold text-[#FFAD49]">{result.voto}</p>
          </div>
        </div>
      </div>
    </div>
  );
});

export default MediaCard;