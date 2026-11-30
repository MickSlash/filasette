import { memo } from "react";
import type { AnimeResult } from "~/types/anime";
import type { FilmResult } from "~/types/film";
import type { SerieResult } from "~/types/serietv";
import PosterCard, { PosterCardSkeleton } from "./PosterCard";

export type CatalogMediaType = "anime" | "film" | "serietv";
export type CatalogItem = AnimeResult | FilmResult | SerieResult;

interface CatalogCardProps {
  type: CatalogMediaType;
  item: CatalogItem;
  /** Posizione nella pagina caricata: usata per scaglionare l'animazione d'ingresso */
  index: number;
}

/** Card del catalogo: adatta i dati dell'API alla card condivisa. */
const CatalogCard = memo(function CatalogCard({ type, item, index }: CatalogCardProps) {
  return (
    <PosterCard
      href={`/${type}/${item.slug}`}
      title={item.titolo}
      poster={item.immagine_poster}
      rating={item.voto}
      year={item.data_uscita}
      // Nel catalogo la bandiera serve solo agli anime (doppiato/sottotitolato)
      language={type === "anime" ? item.lingua : null}
      index={index}
    />
  );
});

export default CatalogCard;

export { PosterCardSkeleton as CatalogCardSkeleton };
