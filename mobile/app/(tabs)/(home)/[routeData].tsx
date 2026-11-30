import { memo, useCallback, useEffect, useMemo, useState } from "react";
import {
  SafeAreaView,
  ScrollView,
  Text,
  View,
  Pressable,
  FlatList,
} from "react-native";
import { Image } from "expo-image";
import { useWindowDimensions } from "react-native";
import useDetailMedia from "../../../hooks/useDetailMedia";
import StreamingButton from "../../../components/StreamingButton";
import EpisodesList from "../../../components/EpisodesList";
import { transformImageUrl } from "../../../utils/imageUtils";
import Ionicons from "@expo/vector-icons/Ionicons";
import { LinearGradient } from "expo-linear-gradient";
import tw from "twrnc";
import ReadMore from "../../../components/detail/ReadMore";
import LoadingIndicator from "../../../components/LoadingIndicator";
import { useLocalSearchParams, useNavigation } from "expo-router";
import Ratings from "../../../components/detail/Ratings";
import { StatusBar } from "expo-status-bar";
import useAddDeleteLikeMutation from "../../../hooks/useAddDeleteLike";
import ToastComponent from "../../../components/ToastComponent";
import { convertTime } from "../../../utils/convert_time";
import Screenshot from "../../../components/detail/Screenshot";
import Trailer from "../../../components/detail/Trailer";
import CommentiComponent from "../../../components/detail/Commenti";
import ImageGallery from "../../../components/detail/ImageGallery";
import useAddRemoveWatchedMutation from "../../../hooks/useAddRemoveWatched";
import { ImmaginiScreenshot } from "../../../types/types";
import { hapticLight, hapticSuccess } from "../../../utils/haptics";


const GRADIENT_COLORS = [
  { color: "#181818", offset: 0 },
  { color: "hsla(0,0%,9%,.987)", offset: 0.0162 },
  { color: "hsla(0,0%,9%,.951)", offset: 0.031 },
  { color: "hsla(0,0%,9%,.896)", offset: 0.045 },
  { color: "hsla(0,0%,9%,.825)", offset: 0.058 },
  { color: "hsla(0,0%,9%,.741)", offset: 0.0706 },
  { color: "hsla(0,0%,9%,.648)", offset: 0.0824 },
  { color: "hsla(0,0%,9%,.55)", offset: 0.0942 },
  { color: "hsla(0,0%,9%,.45)", offset: 0.1058 },
  { color: "hsla(0,0%,9%,.352)", offset: 0.1176 },
  { color: "hsla(0,0%,9%,.259)", offset: 0.1294 },
  { color: "hsla(0,0%,9%,.175)", offset: 0.142 },
  { color: "hsla(0,0%,9%,.104)", offset: 0.155 },
  { color: "hsla(0,0%,9%,.049)", offset: 0.169 },
  { color: "hsla(0,0%,9%,.013)", offset: 0.1838 },
  { color: "hsla(0,0%,9%,0)", offset: 0.2 },
];

const DetailScreen = () => {
  // HOOKS CALL
  const navigation = useNavigation();
  const { routeData } = useLocalSearchParams<{ routeData: string }>();
  const { data: detailMedia, isLoading } = useDetailMedia(routeData);
  const mutation = useAddDeleteLikeMutation();
  const {
    mutateAsync: addRemoveWatched,
    isSuccess,
    isError,
    isPending,
  } = useAddRemoveWatchedMutation();
  const { width, height } = useWindowDimensions();
  // STATES
  const [isFavorite, setIsFavorite] = useState<boolean>(false);
  const [isCompleted, setIsCompleted] = useState<boolean>(false);
  const [errorWatched, setErrorWatched] = useState<string>("");
  const [galleryVisible, setGalleryVisible] = useState<boolean>(false);
  const [selectedImageIndex, setSelectedImageIndex] = useState<number>(0);
  const isMovie = detailMedia?.streaming_link ? true : false;
  const seasonNames = detailMedia?.seriestagioni
    ? detailMedia.seriestagioni.map((season) => season.numero_stagione)
    : detailMedia?.animestagioni?.map((season) => season.numero_stagione);
  const specialSeason = seasonNames?.includes(0) ?? false;
  const [selectedIndex, setSelectedIndex] = useState<number>(
    seasonNames ? 1 : 0
  );
  const media_type: "film" | "serietv" | "anime" = isMovie
    ? "film"
    : detailMedia?.seriestagioni
    ? "serietv"
    : detailMedia?.animestagioni
    ? "anime"
    : "film";

  useEffect(() => {
    if (specialSeason) {
      setSelectedIndex(1);
    } else {
      setSelectedIndex(0);
    }
  }, [specialSeason]);

  useEffect(() => {
    setIsFavorite(detailMedia?.is_favorite ?? false);
    setIsCompleted(detailMedia?.is_completed ?? false);
  }, [detailMedia]);

  const onFavoritePress = () => {
    hapticLight();
    setIsFavorite(!isFavorite);
    const action = isFavorite ? "REMOVE" : "ADD";
    mutation.mutate({ action, media_type, media_id: detailMedia?.id ?? 0 });
  };

  const onWatchedPress = async () => {
    hapticSuccess();
    setIsCompleted(!isCompleted);
    try {
      await addRemoveWatched({
        tipo: media_type,
        id: detailMedia?.id ?? 0,
        visto: !isCompleted,
      });
    } catch (error) {
      setErrorWatched(
        `Errore! Impossibile ${isCompleted ? "rimuovere" : "aggiungere"} ${
          detailMedia?.titolo
        } ai contenuti visti.`
      );
      setIsCompleted(!isCompleted);
    }
  };

  const openGallery = useCallback((index: number) => {
    setSelectedImageIndex(index);
    setGalleryVisible(true);
  }, []);

  const closeGallery = useCallback(() => {
    setGalleryVisible(false);
  }, []);

  const trailerHeader = useMemo(
    () =>
      detailMedia ? (
        <Trailer
          trailer={detailMedia.trailer}
          backgroundPoster={detailMedia.immagine_background}
        />
      ) : null,
    [detailMedia?.trailer, detailMedia?.immagine_background]
  );

  const screenshotKeyExtractor = useCallback(
    (item: ImmaginiScreenshot) => item.id.toString(),
    []
  );

  const renderScreenshot = useCallback(
    ({ item, index }: { item: ImmaginiScreenshot; index: number }) => (
      <Screenshot
        key={item.id}
        immagine_url={item.immagini}
        onPress={() => openGallery(index)}
      />
    ),
    [openGallery]
  );

  const episodiStagione = useMemo(() => {
    if (!detailMedia) return undefined;
    if (specialSeason) {
      return [
        ...(detailMedia.animestagioni?.[selectedIndex]?.stagione_speciali ?? []),
        ...(detailMedia.seriestagioni?.[selectedIndex]?.stagione ??
          detailMedia.animestagioni?.[selectedIndex]?.stagione ??
          []),
      ];
    }
    return (
      detailMedia.seriestagioni?.[selectedIndex]?.stagione ||
      detailMedia.animestagioni?.[selectedIndex]?.stagione
    );
  }, [detailMedia, selectedIndex, specialSeason]);

  const navigateBack = () => {
    navigation.goBack();
  };

  if (isLoading) {
    return <LoadingIndicator visible={isLoading} />;
  }

  return (
    <>
      {!isLoading && (
        <ScrollView
          contentContainerStyle={{ paddingBottom: 20 }}
          scrollIndicatorInsets={{ right: 1 }}
          style={tw`flex-1 grow-1 w-full bg-neutral-900`}
        >
          <StatusBar hidden />
          <View style={tw`w-full`}>
            <SafeAreaView style={tw`absolute z-20 android:mt-10`}>
              <View
                style={tw`px-4 flex-row justify-between items-center w-full`}
              >
                <Pressable style={tw`rounded-xl p-1 bg-opacity-60 bg-zinc-700`}>
                  <Ionicons
                    name="chevron-back-sharp"
                    size={32}
                    color="white"
                    onPress={navigateBack}
                  />
                </Pressable>
                <View style={tw`flex-row items-center gap-2`}>
                  <Pressable
                    style={tw`bg-opacity-60 bg-zinc-700 p-2 rounded-full `}
                    onPress={() => onFavoritePress()}
                  >
                    <Ionicons
                      name="heart-sharp"
                      size={30}
                      color={isFavorite ? "red" : "white"}
                    />
                  </Pressable>
                  <Pressable
                    style={tw`bg-opacity-60 bg-zinc-700 p-2 rounded-full `}
                    onPress={onWatchedPress}
                  >
                    <Ionicons
                      name="checkmark-sharp"
                      size={30}
                      color={isCompleted ? "#4CBB17" : "white"}
                    />
                  </Pressable>
                </View>
              </View>
            </SafeAreaView>
            <View>
              <Image
                contentFit="cover"
                source={transformImageUrl(detailMedia?.immagine_background!)}
                style={{ width: width, height: height * 0.55 }}
              />
              <LinearGradient
                colors={GRADIENT_COLORS.map((color) => color.color) as [string, string, ...string[]]}
                locations={GRADIENT_COLORS.map((color) => color.offset) as [number, number, ...number[]]}
                style={{
                  width,
                  height: height * 0.8,
                  position: "absolute",
                  bottom: 0,
                  left: 0,
                  right: 0,
                }}
                start={{ x: 0.5, y: 1 }}
                end={{ x: 0.5, y: 0.1 }}
              />
              <View
                style={tw`flex-row items-center gap-2 px-4 absolute bottom-0`}
              >
                <View
                  style={tw`border-2 border-gray-300 border-opacity-30 rounded-lg px-2 py-1 bg-black bg-opacity-60`}
                >
                  <Text style={tw`text-gray-100 font-semibold text-base`}>
                    {detailMedia?.data_uscita}
                  </Text>
                </View>
                <View
                  style={tw`border-2 border-gray-300 border-opacity-30 rounded-lg px-2 py-1 bg-black bg-opacity-60`}
                >
                  <Text style={tw`text-gray-100 font-semibold text-base`}>
                    {detailMedia?.età_consigliata}
                  </Text>
                </View>
                {Boolean(detailMedia?.qualità_video) && (
                  <View
                    style={tw`border-2 border-gray-300 border-opacity-30 rounded-lg px-2 py-1 bg-black bg-opacity-60`}
                  >
                    <Text style={tw`text-gray-100 font-semibold text-base`}>
                      {detailMedia?.qualità_video}
                    </Text>
                  </View>
                )}
                <View
                  style={tw`border-2 border-gray-300 border-opacity-30 px-2 py-1 bg-black bg-opacity-60 rounded-lg`}
                >
                  <Text style={tw`text-gray-100 font-bold text-base`}>
                    {detailMedia?.lingua}
                  </Text>
                </View>
              </View>
            </View>
            {/* Voto */}
            <Ratings voto={detailMedia?.voto} />
          </View>
          <View style={tw`w-full mt-5`}>
            {/* Titolo */}
            {!isMovie ? (
              <Text
                style={tw.style(`text-gray-400 px-4 text-lg mt-3`, {
                  fontFamily: "Inter_400Regular",
                })}
              >
                {convertTime(detailMedia!.durata)} per episodio
                <Text>
                  {" "}
                  |{" "}
                  {specialSeason
                    ? seasonNames!.length - 1
                    : seasonNames?.length}{" "}
                  {seasonNames!.length > 1 ? "stagioni" : "stagione"}
                </Text>
              </Text>
            ) : (
              <Text
                style={tw`text-gray-400 px-4 text-lg font-extrabold tracking-wider mt-3`}
              >
                Durata : {convertTime(detailMedia!.durata)}
              </Text>
            )}
          </View>
          <View style={tw`w-full mt-8`}>
            {/* Titolo */}
            <Text
              style={tw.style(`text-[#E7EFFF] uppercase text-3xl px-4`, {
                fontFamily: "Oswald_700Bold",
              })}
            >
              {detailMedia?.titolo}
            </Text>
          </View>

          {/* Generi */}
          <FlatList
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={tw`flex-grow px-4 mt-5`}
            data={detailMedia?.genere}
            keyExtractor={(item) => item.id.toString()}
            renderItem={({ item }) => (
              <Pressable
                key={item.id}
                style={tw`bg-opacity-50 bg-zinc-700 p-3 mr-2 rounded-2xl shadow-md`}
              >
                <Text
                  style={tw`text-neutral-200 font-semibold text-sm uppercase`}
                >
                  {item.genere}
                </Text>
              </Pressable>
            )}
          />

          {/* Descrizione */}
          {detailMedia?.descrizione && detailMedia?.descrizione.length > 300 ? (
            <ReadMore
              screenWidth={width}
              screenHeight={height}
              descrizione={detailMedia?.descrizione}
            />
          ) : (
            <Text
              style={tw.style(`text-neutral-50 px-4 my-4 text-lg`, {
                fontFamily: "Inter_300Light",
              })}
            >
              {detailMedia?.descrizione}
            </Text>
          )}

          {/* Screenshot */}
          {detailMedia?.immagini_screenshot && (
            <FlatList
              horizontal
              showsHorizontalScrollIndicator={false}
              overScrollMode="never"
              initialNumToRender={6}
              contentContainerStyle={tw`flex-grow my-6 gap-4 px-3`}
              ListHeaderComponent={trailerHeader}
              data={detailMedia.immagini_screenshot}
              keyExtractor={screenshotKeyExtractor}
              renderItem={renderScreenshot}
            />
          )}

          {/* Streaming Button o Episodi */}
          {isMovie && (
            <StreamingButton
              immagine_background={detailMedia?.immagine_background}
              streaming_url={detailMedia?.streaming_link?.[0]?.link_embedded}
              titolo={detailMedia!.titolo}
              id={detailMedia?.id!}
              media_id={detailMedia?.id!}
              media_type={media_type}
              is_completed={detailMedia?.is_completed}
              logo={detailMedia?.logo}
            />
          )}
          {!isMovie && (
            <>
              <View style={tw`flex-row justify-between items-center px-4 mb-2`}>
                <Text
                  style={tw`text-neutral-50 text-2xl font-bold uppercase`}
                >
                  Stagioni
                </Text>
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={tw`px-3 gap-2 mb-4`}
              >
                {seasonNames?.map((seasonName) => (
                  <Pressable
                    key={seasonName}
                    style={[
                      tw`rounded-xl p-4 bg-neutral-800 border-2`,
                      selectedIndex ===
                      (specialSeason ? seasonName : seasonName - 1)
                        ? tw`bg-orange-500`
                        : tw` `,
                    ]}
                    onPress={() =>
                      setSelectedIndex(
                        specialSeason ? seasonName : seasonName - 1
                      )
                    }
                  >
                    <Text style={tw`text-[#E7EFFF]`} key={seasonName}>
                      {`Stagione ${seasonName}`}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
              <EpisodesList
                stagione={episodiStagione ?? []}
                immagine_background={detailMedia?.immagine_background}
                titolo={detailMedia?.titolo}
                media_type={media_type}
                media_id={detailMedia?.id ?? 0}
                numero_stagione={seasonNames?.[selectedIndex]}
                logo={detailMedia?.logo}
              />
            </>
          )}

          {/* Commenti */}
          <CommentiComponent
            commenti={detailMedia?.commenti}
            absolute_url={detailMedia?.absolute_url || ""}
          />

          {/* Toast Component */}
          {mutation.isSuccess && (
            <ToastComponent
              type="success"
              title={`${detailMedia?.titolo}`}
              message={
                isFavorite
                  ? "Aggiunto ai preferiti 💖"
                  : "Rimosso dai preferiti 💔"
              }
              position="bottom"
            />
          )}
          {mutation.isError && (
            <ToastComponent
              type="error"
              title={`Impossibile aggiungere ${detailMedia?.titolo} ai preferiti`}
              message="Riprova piú tardi..."
              position="bottom"
            />
          )}
          {mutation.isPending && (
            <ToastComponent
              type="info"
              title="Caricamento..."
              message="Aspetta..."
              position="bottom"
            />
          )}
          {isSuccess && (
            <ToastComponent
              type="success"
              title={`${detailMedia?.titolo}`}
              message={
                isCompleted
                  ? "Aggiunto come completato ✅"
                  : "Rimosso come completato ❌"
              }
              position="bottom"
            />
          )}
          {isError && (
            <ToastComponent
              type="error"
              title={errorWatched}
              message="Riprova più tardi..."
              position="bottom"
            />
          )}
        </ScrollView>
      )}

      {/* Image Gallery Modal */}
      {detailMedia?.immagini_screenshot && (
        <ImageGallery
          images={detailMedia.immagini_screenshot}
          initialIndex={selectedImageIndex}
          visible={galleryVisible}
          onClose={closeGallery}
        />
      )}
    </>
  );
};

export default memo(DetailScreen);
