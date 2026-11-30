import tw from "twrnc";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { memo, useCallback, useEffect, useRef, useState, useMemo } from "react";
import useFetchAllMedia from "../../hooks/getAllMedia";
import {
  Pressable,
  Text,
  View,
  useWindowDimensions,
  TouchableOpacity,
  ScrollView,
  LayoutChangeEvent,
} from "react-native";
import LoadingIndicator from "../../components/LoadingIndicator";
import FilterModal from "../../components/FilterModal";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useFocusEffect } from "@react-navigation/native";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import ToastComponent from "../../components/ToastComponent";
import { FlashList } from "@shopify/flash-list";
import { MediaProps } from "../../types/types";
import { SkeletonLoader } from "../../components/skeletons";
import { hapticLight, hapticSelection } from "../../utils/haptics";

interface CategoryItem {
  key: "film" | "serietv" | "anime";
  label: string;
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
}

const CATEGORIES: CategoryItem[] = [
  { key: "film", label: "Film", icon: "movie-open-outline" },
  { key: "serietv", label: "Serie TV", icon: "television-classic" },
  { key: "anime", label: "Anime", icon: "lightning-bolt" },
];

const getOrderLabel = (orderVal: string): string => {
  switch (orderVal) {
    case "-voto": return "Migliori";
    case "voto": return "Peggiori";
    case "-titolo": return "Z-A";
    case "titolo": return "A-Z";
    case "-data_uscita": return "Recenti";
    case "data_uscita": return "Meno Recenti";
    case "popular": return "Più Popolari";
    case "-popular": return "Meno Popolari";
    default: return orderVal;
  }
};

const MediaList = () => {
  const router = useRouter();
  const { genere } = useLocalSearchParams<{ genere: string }>();
  const [modalVisible, setModalVisible] = useState(false);
  const [media_type, setMedia_type] = useState<"film" | "serietv" | "anime">("film");
  const [selectedGenres, setSelectedGenres] = useState<string[]>([]);
  const [rating, setRating] = useState(0);
  const [orderBy, setOrderby] = useState("");
  const { width } = useWindowDimensions();
  const padding = 16; // Padding totale tra gli elementi
  const tileSizeWidth = (width - padding * 3) / 2;
  const tileSizeHeight = tileSizeWidth * 1.5;
  const margin = 8;

  // FlashList ref
  const flashListRef = useRef<FlashList<MediaProps>>(null);

  const {
    data,
    isFetched,
    isFetching,
    isRefetching,
    isLoading,
    isError,
    fetchNextPage,
    refetch,
    isFetchingNextPage,
  } = useFetchAllMedia(media_type, {
    voto: rating,
    generi: selectedGenres,
    order_by: orderBy,
  });

  // Flat data memoized
  const flatData = useMemo(() => 
    data?.pages.flatMap((page) => page.results) || [], 
    [data]
  );

  // Active filters count
  const activeFilterCount = useMemo(() => {
    let count = selectedGenres.length;
    if (rating > 0) count += 1;
    if (orderBy) count += 1;
    return count;
  }, [selectedGenres, rating, orderBy]);

  const hasActiveFilters = activeFilterCount > 0;

  // Callback stabili per FlashList
  const keyExtractor = useCallback(
    (item: MediaProps, index: number) => item?.id_meilisearch ? `${item.id_meilisearch}` : `explore-${index}`,
    []
  );

  const renderItem = useCallback(
    ({ item }: { item: MediaProps }) => (
      <View
        style={tw.style({ margin: margin, width: width / 2 - margin })}
      >
        <TouchableOpacity
          style={tw`w-full`}
          activeOpacity={0.85}
          onPress={() =>
            router.push({
              pathname: "/(tabs)/(home)/[routeData]",
              params: { routeData: item.absolute_url },
            })
          }
        >
          <Image
            source={{
              uri: item.immagine_poster,
            }}
            contentFit="cover"
            recyclingKey={item.immagine_poster}
            transition={200}
            style={tw.style(`rounded-2xl`, {
              width: tileSizeWidth,
              height: tileSizeHeight,
            })}
          />
        </TouchableOpacity>
        <Text
          ellipsizeMode="tail"
          numberOfLines={1}
          style={tw`text-[#E7EFFF] p-2 font-semibold text-center text-base`}
        >
          {item.titolo}
        </Text>
      </View>
    ),
    [router, width, margin, tileSizeWidth, tileSizeHeight]
  );

  const handleEndReached = useCallback(() => {
    fetchNextPage();
  }, [fetchNextPage]);

  const listFooter = useCallback(
    () =>
      isFetchingNextPage ? (
        <View style={tw`flex-row justify-center my-4`}>
          <View style={tw`mr-2`}>
            <SkeletonLoader width={tileSizeWidth} height={tileSizeHeight} borderRadius={12} />
          </View>
          <SkeletonLoader width={tileSizeWidth} height={tileSizeHeight} borderRadius={12} />
        </View>
      ) : null,
    [isFetchingNextPage, tileSizeWidth, tileSizeHeight]
  );

  useEffect(() => {
    if (genere) {
      setSelectedGenres([...selectedGenres, genere]);
    }
    return () => {
      setSelectedGenres([]);
    };
  }, [genere]);

  useFocusEffect(
    useCallback(() => {
      return () => {
        setSelectedGenres([]);
        setRating(0);
        setOrderby("");
        setMedia_type("film");
        setModalVisible(false);
        flashListRef.current?.scrollToOffset({ offset: 0, animated: true });
      };
    }, [])
  );

  if (isError)
    return (
      <ToastComponent
        type="error"
        title="Errore durante la richiesta..."
        message="Errore! Non siamo riusciti a recuperare i dati."
      />
    );

  if (isLoading) {
    return <LoadingIndicator visible={isLoading} />;
  }

  return (
    <>
      <SafeAreaView edges={['top']} style={tw`bg-black`}>
        {/* Top Header Row */}
        <View style={tw`flex-row items-center justify-between px-4 pt-2 pb-3`}>
          <View>
            <Text
              style={tw.style(
                `text-[#E7EFFF] text-2xl font-bold tracking-wider uppercase`,
                { fontFamily: "Oswald_700Bold" }
              )}
            >
              Esplora
            </Text>
            <Text style={tw`text-gray-400 text-xs tracking-wider uppercase -mt-1 font-medium`}>
              Catalogo Completo
            </Text>
          </View>

          {/* Filter Button with active count badge */}
          <TouchableOpacity
            onPress={() => {
              hapticLight();
              setModalVisible(true);
            }}
            style={tw.style(
              `flex-row items-center rounded-full px-3.5 py-2 border`,
              hasActiveFilters
                ? `bg-blue-950/40 border-blue-600/60`
                : `bg-neutral-900 border-neutral-800`
            )}
            activeOpacity={0.7}
          >
            <MaterialCommunityIcons
              name="tune-vertical"
              size={17}
              color={hasActiveFilters ? "#60A5FA" : "#9CA3AF"}
            />
            <Text
              style={tw.style(
                `text-xs font-semibold ml-1.5`,
                hasActiveFilters ? `text-blue-400` : `text-neutral-300`
              )}
            >
              Filtri
            </Text>
            {activeFilterCount > 0 && (
              <View style={tw`ml-1.5 bg-blue-600 rounded-full w-4.5 h-4.5 items-center justify-center`}>
                <Text style={tw`text-white text-[10px] font-bold`}>
                  {activeFilterCount}
                </Text>
              </View>
            )}
          </TouchableOpacity>
        </View>

        {/* Premium Segmented Category Selector */}
        <View style={tw`px-4 pb-3`}>
          <View style={tw`flex-row bg-neutral-900/90 border border-neutral-800 rounded-2xl p-1`}>
            {CATEGORIES.map((cat) => {
              const isActive = media_type === cat.key;
              return (
                <TouchableOpacity
                  key={cat.key}
                  onPress={() => {
                    if (media_type !== cat.key) {
                      hapticSelection();
                      setMedia_type(cat.key);
                      flashListRef.current?.scrollToOffset({ offset: 0, animated: true });
                    }
                  }}
                  style={tw.style(
                    `flex-1 flex-row items-center justify-center py-2.5 rounded-xl`,
                    isActive
                      ? `bg-blue-600 shadow-md`
                      : `bg-transparent`
                  )}
                  activeOpacity={0.8}
                >
                  <MaterialCommunityIcons
                    name={cat.icon}
                    size={18}
                    color={isActive ? "#FFFFFF" : "#9CA3AF"}
                    style={tw`mr-1.5`}
                  />
                  <Text
                    style={tw.style(
                      `text-xs uppercase tracking-wider`,
                      isActive
                        ? `text-white font-bold`
                        : `text-neutral-400 font-medium`
                    )}
                  >
                    {cat.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Active Filters Quick-Bar (Removable Chips) */}
        {hasActiveFilters && (
          <View style={tw`px-4 pb-2.5`}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={tw`flex-row items-center`}
            >
              {selectedGenres.map((genre) => (
                <TouchableOpacity
                  key={genre}
                  onPress={() => {
                    hapticLight();
                    setSelectedGenres((prev) => prev.filter((g) => g !== genre));
                  }}
                  style={tw`flex-row items-center bg-neutral-800/90 border border-neutral-700/80 rounded-full px-3 py-1 mr-2`}
                  activeOpacity={0.7}
                >
                  <Text style={tw`text-xs font-medium text-neutral-200 mr-1.5`}>
                    {genre}
                  </Text>
                  <MaterialCommunityIcons name="close-circle" size={14} color="#9CA3AF" />
                </TouchableOpacity>
              ))}

              {rating > 0 && (
                <TouchableOpacity
                  onPress={() => {
                    hapticLight();
                    setRating(0);
                  }}
                  style={tw`flex-row items-center bg-amber-500/20 border border-amber-500/40 rounded-full px-3 py-1 mr-2`}
                  activeOpacity={0.7}
                >
                  <MaterialCommunityIcons name="star" size={12} color="#FBBF24" style={tw`mr-1`} />
                  <Text style={tw`text-xs font-semibold text-amber-300 mr-1.5`}>
                    {rating}+
                  </Text>
                  <MaterialCommunityIcons name="close-circle" size={14} color="#FBBF24" />
                </TouchableOpacity>
              )}

              {Boolean(orderBy) && (
                <TouchableOpacity
                  onPress={() => {
                    hapticLight();
                    setOrderby("");
                  }}
                  style={tw`flex-row items-center bg-blue-500/20 border border-blue-500/40 rounded-full px-3 py-1 mr-2`}
                  activeOpacity={0.7}
                >
                  <Text style={tw`text-xs font-semibold text-blue-300 mr-1.5`}>
                    {getOrderLabel(orderBy)}
                  </Text>
                  <MaterialCommunityIcons name="close-circle" size={14} color="#60A5FA" />
                </TouchableOpacity>
              )}

              <TouchableOpacity
                onPress={() => {
                  hapticLight();
                  setSelectedGenres([]);
                  setRating(0);
                  setOrderby("");
                }}
                style={tw`px-2.5 py-1 bg-red-950/40 border border-red-900/60 rounded-full`}
                activeOpacity={0.7}
              >
                <Text style={tw`text-xs font-semibold text-red-400`}>
                  Azzera filtri
                </Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        )}
      </SafeAreaView>

      <FilterModal
        media_type={media_type}
        visible={modalVisible}
        onClose={() => setModalVisible(false)}
        selectedGenres={selectedGenres}
        onSelectGenres={(value) => setSelectedGenres(value)}
        onSelectOrderBy={(value) => setOrderby(value)}
        onRating={(value) => setRating(value)}
        orderBy={orderBy}
        rating={rating}
      />

      <View style={tw`flex-1 bg-neutral-900`}>
        {isRefetching ? (
          <LoadingIndicator visible={isRefetching} />
        ) : (
          <FlashList
            numColumns={2}
            ref={flashListRef}
            estimatedItemSize={314}
            contentContainerStyle={tw`pb-10`}
            data={flatData}
            keyExtractor={keyExtractor}
            renderItem={renderItem}
            onEndReached={handleEndReached}
            onEndReachedThreshold={0.5}
            ListFooterComponent={listFooter}
          />
        )}
      </View>
    </>
  );
};

export default memo(MediaList);
