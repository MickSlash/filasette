import StreamingButton from "./StreamingButton";
import { Episodi } from "../types/types";

const EpisodesListContent = ({
  immagine_background,
  item,
  titolo,
  media_type,
  media_id,
  numero_stagione,
  logo
}: {
  immagine_background: string | undefined;
  item: Episodi;
  titolo: string;
  media_type: string;
  media_id: number;
  numero_stagione?: number;
  logo?: string;
}) => {
  return (
    <StreamingButton
      key={item.id}
      streaming_url={item.streaming_link[0]?.link_embedded}
      immagine_background={immagine_background}
      titolo_episodio={item.nome_episodio}
      numero_episodio={item.numero_episodio}
      numero_stagione={numero_stagione}
      titolo={titolo}
      id={item.id}
      media_id={media_id}
      media_type={media_type}
      // Gli speciali degli anime hanno `titolo` e non il numero dell'episodio
      speciale={item.titolo !== undefined}
      is_completed={item.is_completed}
      logo={logo}
    />
  );
};

export default EpisodesListContent;
