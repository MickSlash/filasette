import { Pressable, Text, View } from "react-native";
import tw from "twrnc";
import FontAwesome6 from "@expo/vector-icons/FontAwesome6"
import { memo, useEffect, useState } from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import Storetime from "../services/video/Storetime";
import CleanKey from "../utils/generate_key";
import { useRouter } from "expo-router";
import { hapticLight } from "../utils/haptics";

interface Props {
  streaming_url : string | undefined;
  immagine_background : string | undefined;
  titolo_episodio? : string;
  numero_episodio? : number;
  numero_stagione? : number;
  titolo : string;
  id : number;
  media_id : number;
  media_type : string;
  speciale?: boolean;
  is_completed?: boolean;
  logo?: string;
}

const StreamingButton = ({ streaming_url, immagine_background, titolo_episodio, numero_episodio, numero_stagione, titolo, id, media_id, media_type, speciale, is_completed, logo }: Props) => {
  const router = useRouter();
  const isMovie = titolo_episodio ? false : true;
  const key = CleanKey(isMovie ? titolo ?? "videoposition" : `${titolo ?? "videoposition"} - ${numero_episodio} - ${titolo_episodio}`);
  const label_btn = titolo_episodio ? titolo_episodio : "Riproduci";
  

  if (!streaming_url) {
    return (
      <View style={tw `px-3`}>
      <View style={tw `p-4 bg-gray-800`}>
        <Text style={tw `text-red-800 text-xl font-bold tracking-tighter`}>
          Video non disponibile.
          In questa demo si possono riprodurre solo i cortometraggi con licenza libera.
        </Text>
      </View>
      </View>
    );
  }
  
  return (
    <View style={tw`px-3`}>
      {isMovie ? (
        <Pressable
          style={tw`w-full p-4 bg-slate-100 border-2 border-neutral-700 rounded-lg`}
          onPress={() => {
            hapticLight();
            router.push({
              pathname: "/(streaming)/video_streaming",
              params: {
                streamingURL: streaming_url
                  .replace(/\(/g, "%28")
                  .replace(/\)/g, "%29"),
                backgroundPoster: immagine_background!,
                videoKey: key,
                object_id: id,
                media_id: media_id,
                tipo: media_type,
                speciale: speciale ? "true" : "false",
                titolo: titolo,
                stagione: numero_stagione?.toString(),
                episodio: numero_episodio?.toString(),
                nomeEpisodio: titolo_episodio,
                logo: logo,
              },
            });
          }}
        >
          <View style={tw`flex-row items-center justify-center gap-2`}>
            <FontAwesome6 name="play" size={20} color="black" />
            <Text
              style={tw`text-black text-center uppercase font-bold text-base tracking-wide`}
            >
              {label_btn}
            </Text>
          </View>
        </Pressable>
      ) : (
        <View style={tw`flex-row w-full items-center bg-gray-800 p-4`}>
          <View style={tw`w-1/4 justify-center items-center pr-5`}>
            <Ionicons
              onPress={() => {
                hapticLight();
                router.push({
                  pathname: "/(streaming)/video_streaming",
                  params: {
                    streamingURL: streaming_url
                      .replace(/\(/g, "%28")
                      .replace(/\)/g, "%29"),
                    backgroundPoster: immagine_background!,
                    videoKey: key,
                    object_id: id,
                    media_id: media_id,
                    tipo: media_type,
                    speciale: speciale ? "true" : "false",
                    titolo: titolo,
                    stagione: numero_stagione?.toString(),
                    episodio: numero_episodio?.toString(),
                    nomeEpisodio: titolo_episodio,
                    logo: logo,
                  },
                });
              }}
              name="play-circle-outline"
              size={50}
              color="white"
            />
          </View>
          <View style={tw`flex-row w-3/4`}>
            <View style={tw`flex-col w-full`}>
              {numero_episodio && (
                <Text style={tw`text-neutral-400	text-base	`}>
                  {"Episodio " + numero_episodio}
                </Text>
              )}
              <View style={tw`flex-row w-full items-center justify-between`}>
                <Text
                  style={tw`text-white uppercase w-4/5 font-bold text-sm tracking-wide`}
                >
                  {label_btn}
                </Text>
                {is_completed && (
                  <View>
                    <Ionicons name="checkmark-sharp" size={30} color="green" />
                  </View>
                )}
              </View>
            </View>
          </View>
        </View>
      )}
    </View>
  );
};

export default memo(StreamingButton);
