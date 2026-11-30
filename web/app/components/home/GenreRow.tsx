import CardGenres from "~/components/CardGenres";
import SectionHeader, { HOME_CONTAINER } from "~/components/home/SectionHeader";
import { animeGenres } from "~/utils/list_genres";

/** "Esplora per genere": tutti i generi anime, con lo stesso componente della pagina di dettaglio. */
export default function GenreRow() {
  return (
    <section aria-labelledby="generi-title" className={HOME_CONTAINER}>
      <SectionHeader
        id="generi"
        title="Esplora per genere"
        description="Trova il prossimo anime partendo da ciò che ti piace."
        href="/anime"
      />
      <CardGenres type="Anime" genres={animeGenres} />
    </section>
  );
}
