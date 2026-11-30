import { memo, useCallback } from "react";
import { Text, TouchableOpacity, View, StyleSheet, Pressable, Platform } from "react-native";
import { Image } from "expo-image";
import { CardMediaProps, ContinueWatching, MediaCard } from "../types/types";
import useImageRetry from "../hooks/retryImageDownload";
import { useRouter } from "expo-router";
import { getOptimizedImageProps } from "../utils/performanceOptimizations";
import { transformImageUrl } from "../utils/imageUtils";
import tw from "twrnc";
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

const CardThumbnail = ({ item, list,...props }: CardMediaProps) => {
  const router = useRouter();
  const { imageKey, retryImageDownload } = useImageRetry();
  // In "Continua a guardare" (list) gli elementi arrivano da GET /api/continua/
  const continueItem = list ? (item as ContinueWatching) : undefined;
  const data = item as MediaCard;
  const absoluteUrl = continueItem ? continueItem.url : data.absolute_url;
  const posterSource = transformImageUrl(data.immagine_poster);
  const backgroundSource = transformImageUrl(continueItem?.immagine ?? continueItem?.poster);
  const completedPercentage = continueItem?.progresso?.percentuale ?? 0;

  const openDetail = useCallback(() => {
    router.push({
      pathname: `/(tabs)/(home)/[routeData]`,
      params: { routeData: absoluteUrl },
    });
  }, [router, absoluteUrl]);

  return (
    <TouchableOpacity
      onPress={openDetail}
    >
      {list ? (
        <View style={tw`px-2`}>
          <View style={tw`relative w-full`}>
            <Image
              style={style.imageBackgroundItem}
              source={backgroundSource}
              contentFit="fill"
              {...getOptimizedImageProps()}
              recyclingKey={backgroundSource}
            />
            <View style={tw`absolute p-1 bottom-0 left-0 w-full h-[10%] z-10`}>
              <View style={tw`w-full rounded-lg bg-gray-600 z-20 mx-auto`}>
                {completedPercentage >= 5 && (
                  <View
                    style={tw`w-[${completedPercentage}%] h-full bg-white rounded-lg`}
                  ></View>
                )}
              </View>
            </View>
            <View
              style={tw`absolute w-full bottom-0 bg-black bg-opacity-70 rounded-b-lg h-[45%]`}
            >
              <View style={tw`flex-row items-center justify-between ${Platform.OS === 'ios' ? 'p-3' : 'p-2'}`}>
                <Pressable
                  // L'elemento di "Continua a guardare" non contiene il link del video: si apre la scheda del titolo
                  onPress={openDetail}
                  style={tw`flex-row items-center bg-red-500 p-2 rounded-full ${Platform.OS === 'ios' ? 'shadow-lg' : 'border-r-4 border-r-black'}`}
                >
                  <MaterialIcons name="play-arrow" size={32} color="white" />
                </Pressable>
                <View style={tw`flex-1 flex-col ml-4`}>
                  <Text
                    ellipsizeMode="tail"
                    numberOfLines={1}
                    style={tw.style(`text-white text-lg w-[80%]`, {
                      fontFamily: "Oswald_700Bold",
                    })}
                  >
                    {continueItem?.titolo}
                  </Text>
                  {continueItem?.etichetta && (
                    <Text
                      ellipsizeMode="tail"
                      numberOfLines={1}
                      style={tw.style(`text-gray-400 w-full`, {
                        fontFamily: "Oswald_700Bold",
                      })}
                    >
                      {continueItem.nome_episodio
                        ? `${continueItem.etichetta} - ${continueItem.nome_episodio}`
                        : continueItem.etichetta}
                    </Text>
                  )}
                </View>
              </View>
            </View>
          </View>
        </View>
      ) : (
        <View style={[style.imageContainer, { ...props.style }]}>
          <Image
            key={imageKey}
            onError={(e) => {
              retryImageDownload();
            }}
            style={style.imageItem}
            source={posterSource}
            contentFit="cover"
            {...getOptimizedImageProps()}
            recyclingKey={posterSource}
          />
          {props.watched && (
            <View style={tw`absolute top-0 right-0 z-20`}>
              <MaterialCommunityIcons name="check-circle" size={40} color="#22C55E" />
            </View>
          )}
          <Text
            ellipsizeMode="tail"
            numberOfLines={1}
            style={style.titleCenter}
          >
            {data.titolo}
          </Text>
        </View>
      )}
    </TouchableOpacity>
  );
};

const style = StyleSheet.create({
  imageContainer: {
    width: 140,
    height: 250,
    marginHorizontal: 8,
  },
  imageContainerList: {
    width: "100%",
    height: 280,
    justifyContent: "center",
    marginHorizontal: 8,
  },
  imageItem: {
    width: "100%",
    height: 220,
    borderRadius: 8,
  },
  imageBackgroundItem: {
    width: "100%",
    height: 200,
    aspectRatio: 16 / 9,
    borderRadius: 8,
    opacity: 0.6,
  },
  titleCenter: {
    display: "flex",
    textAlign: "center",
    justifyContent: "center",
    width: "100%",
    padding: 5,
    marginTop: 5,
    color: "#E7EFFF",
    fontFamily: "Inter_700Bold",
  },
});

export default memo(CardThumbnail);