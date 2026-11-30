import { memo } from "react";
import { Episodi } from "../types/types";
import EpisodesListContent from "./EpisodesListContent";
import { FlatList, View } from "react-native";

interface Props {
  stagione: Episodi[];
  immagine_background: string | undefined;
  titolo?: string;
  media_type: string;
  media_id: number;
  numero_stagione?: number;
  logo?: string;
}

const EpisodesList = ({
  stagione,
  immagine_background,
  titolo,
  media_type,
  media_id,
  numero_stagione,
  logo
}: Props) => {
  return (
    <View>
      <FlatList
        data={stagione}
        showsVerticalScrollIndicator={false}
        scrollEnabled={false}
        contentContainerStyle={{ flexGrow: 1, gap: 10, width: "100%" }}
        initialNumToRender={5}
        keyExtractor={(item, index) => item.id.toString()}
        renderItem={({ item }) => (
          <EpisodesListContent
            key={item.nome_episodio}
            immagine_background={immagine_background}
            item={item}
            titolo={titolo ?? ""}
            media_type={media_type}
            media_id={media_id}
            numero_stagione={numero_stagione}
            logo={logo}
          />
        )}
      />
    </View>
  );
};

export default memo(EpisodesList);
