import React, { useState, useMemo, useCallback } from "react";
import {
  ScrollView,
  Text,
  View,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
} from "react-native";
import tw from "twrnc";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { useRouter } from "expo-router";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";

import ListMedia from "../../components/ListMedia";
import useFavorites from "../../hooks/getFavorites";
import useWatchLater from "../../hooks/getToWatchLater";
import useWatchedMedia from "../../hooks/getWatched";
import ToastComponent from "../../components/ToastComponent";
import { hapticLight, hapticSelection } from "../../utils/haptics";

type MainTab = "favorites" | "watch_later" | "watched";
type SubFilter = "all" | "film" | "serietv" | "anime";

interface TabConfig {
  key: MainTab;
  label: string;
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  color: string;
}

const MAIN_TABS: TabConfig[] = [
  { key: "favorites", label: "Preferiti", icon: "heart", color: "#EF4444" },
  { key: "watch_later", label: "Da Guardare", icon: "bookmark", color: "#F59E0B" },
  { key: "watched", label: "Visti", icon: "eye-check", color: "#10B981" },
];

const SUB_FILTERS: { key: SubFilter; label: string }[] = [
  { key: "all", label: "Tutti" },
  { key: "film", label: "Film" },
  { key: "serietv", label: "Serie TV" },
  { key: "anime", label: "Anime" },
];

const MyListsScreen = () => {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<MainTab>("favorites");
  const [subFilter, setSubFilter] = useState<SubFilter>("all");
  const [refreshing, setRefreshing] = useState(false);

  // Fetch data independently without cross-blocking
  const {
    data: favoritesData,
    isLoading: isLoadingFavorites,
    error: errorFavorites,
    refetch: refetchFavorites,
  } = useFavorites();

  const {
    data: watchLaterData,
    isLoading: isLoadingWatchLater,
    error: errorWatchLater,
    refetch: refetchWatchLater,
  } = useWatchLater();

  const {
    data: watchedData,
    isLoading: isLoadingWatched,
    error: errorWatched,
    refetch: refetchWatched,
  } = useWatchedMedia();

  // Counts for each tab
  const favoritesCount = useMemo(() => {
    if (!favoritesData) return 0;
    return (
      (favoritesData.film?.length || 0) +
      (favoritesData.serietv?.length || 0) +
      (favoritesData.anime?.length || 0)
    );
  }, [favoritesData]);

  const watchLaterCount = useMemo(() => {
    if (!watchLaterData) return 0;
    return (
      (watchLaterData.film?.length || 0) +
      (watchLaterData.serietv?.length || 0) +
      (watchLaterData.anime?.length || 0)
    );
  }, [watchLaterData]);

  const watchedCount = useMemo(() => {
    if (!watchedData) return 0;
    return (
      (watchedData.film?.length || 0) +
      (watchedData.serietv?.length || 0) +
      (watchedData.anime?.length || 0)
    );
  }, [watchedData]);

  const activeCount = useMemo(() => {
    switch (activeTab) {
      case "favorites": return favoritesCount;
      case "watch_later": return watchLaterCount;
      case "watched": return watchedCount;
    }
  }, [activeTab, favoritesCount, watchLaterCount, watchedCount]);

  // Current active data
  const activeData = useMemo(() => {
    switch (activeTab) {
      case "favorites": return favoritesData;
      case "watch_later": return watchLaterData;
      case "watched": return watchedData;
    }
  }, [activeTab, favoritesData, watchLaterData, watchedData]);

  const isActiveLoading = useMemo(() => {
    switch (activeTab) {
      case "favorites": return isLoadingFavorites && !favoritesData;
      case "watch_later": return isLoadingWatchLater && !watchLaterData;
      case "watched": return isLoadingWatched && !watchedData;
    }
  }, [activeTab, isLoadingFavorites, favoritesData, isLoadingWatchLater, watchLaterData, isLoadingWatched, watchedData]);

  const activeError = useMemo(() => {
    switch (activeTab) {
      case "favorites": return errorFavorites;
      case "watch_later": return errorWatchLater;
      case "watched": return errorWatched;
    }
  }, [activeTab, errorFavorites, errorWatchLater, errorWatched]);

  // Pull-to-refresh targeted at active tab
  const onRefresh = useCallback(async () => {
    hapticLight();
    setRefreshing(true);
    try {
      if (activeTab === "favorites") {
        await refetchFavorites();
      } else if (activeTab === "watch_later") {
        await refetchWatchLater();
      } else {
        await refetchWatched();
      }
    } finally {
      setRefreshing(false);
    }
  }, [activeTab, refetchFavorites, refetchWatchLater, refetchWatched]);

  // Titles based on active tab
  const titles = useMemo(() => {
    switch (activeTab) {
      case "favorites":
        return { film: "Film Preferiti", serietv: "Serie TV Preferite", anime: "Anime Preferiti" };
      case "watch_later":
        return { film: "Film da guardare", serietv: "Serie TV da guardare", anime: "Anime da guardare" };
      case "watched":
        return { film: "Film Visti", serietv: "Serie TV Viste", anime: "Anime Visti" };
    }
  }, [activeTab]);

  const hasFilm = Boolean(activeData?.film && activeData.film.length > 0);
  const hasSerie = Boolean(activeData?.serietv && activeData.serietv.length > 0);
  const hasAnime = Boolean(activeData?.anime && activeData.anime.length > 0);

  const isTabEmpty = !hasFilm && !hasSerie && !hasAnime;

  // Check if subFilter matches any existing content
  const shouldShowFilm = (subFilter === "all" || subFilter === "film") && hasFilm;
  const shouldShowSerie = (subFilter === "all" || subFilter === "serietv") && hasSerie;
  const shouldShowAnime = (subFilter === "all" || subFilter === "anime") && hasAnime;

  const noSubFilterResults = !shouldShowFilm && !shouldShowSerie && !shouldShowAnime && !isTabEmpty;

  return (
    <SafeAreaView edges={["top"]} style={tw`flex-1 bg-black`}>
      <StatusBar style="light" />

      {/* Header Bar */}
      <View style={tw`px-4 pt-2 pb-3 flex-row items-center justify-between`}>
        <View>
          <Text
            style={tw.style(
              `text-[#E7EFFF] text-2xl font-bold tracking-wider uppercase`,
              { fontFamily: "Oswald_700Bold" }
            )}
          >
            Le Mie Liste
          </Text>
          <Text style={tw`text-gray-400 text-xs tracking-wider uppercase -mt-1 font-medium`}>
            {activeCount} {activeCount === 1 ? "contenuto salvato" : "contenuti salvati"}
          </Text>
        </View>

        {activeCount > 0 && (
          <View style={tw`bg-neutral-900 border border-neutral-800 rounded-full px-3 py-1`}>
            <Text style={tw`text-neutral-300 text-xs font-semibold`}>
              Totale: {activeCount}
            </Text>
          </View>
        )}
      </View>

      {/* Main Tabs Selector */}
      <View style={tw`pb-2.5`}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={tw`flex-row items-center px-4 gap-2`}
        >
          {MAIN_TABS.map((tab) => {
            const isActive = activeTab === tab.key;
            const count =
              tab.key === "favorites"
                ? favoritesCount
                : tab.key === "watch_later"
                ? watchLaterCount
                : watchedCount;

            return (
              <TouchableOpacity
                key={tab.key}
                onPress={() => {
                  if (activeTab !== tab.key) {
                    hapticSelection();
                    setActiveTab(tab.key);
                    setSubFilter("all");
                  }
                }}
                style={tw.style(
                  `flex-row items-center px-4 py-2.5 rounded-2xl border`,
                  isActive
                    ? `bg-blue-600 border-blue-500 shadow-md`
                    : `bg-neutral-900 border-neutral-800`
                )}
                activeOpacity={0.8}
              >
                <MaterialCommunityIcons
                  name={tab.icon}
                  size={16}
                  color={isActive ? "#FFFFFF" : "#9CA3AF"}
                  style={tw`mr-1.5`}
                />
                <Text
                  style={tw.style(
                    `text-xs font-semibold mr-1.5`,
                    isActive ? `text-white font-bold` : `text-neutral-300 font-medium`
                  )}
                >
                  {tab.label}
                </Text>
                {count > 0 && (
                  <View
                    style={tw.style(
                      `rounded-full px-1.5 py-0.5`,
                      isActive ? `bg-blue-800/90` : `bg-neutral-800 border border-neutral-700/60`
                    )}
                  >
                    <Text
                      style={tw.style(
                        `text-[10px] font-bold`,
                        isActive ? `text-white` : `text-neutral-400`
                      )}
                    >
                      {count}
                    </Text>
                  </View>
                )}
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Sub-Filters Row (Tutti / Film / Serie TV / Anime) */}
      {!isTabEmpty && !isActiveLoading && (
        <View style={tw`pb-3`}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={tw`flex-row items-center px-4 gap-2`}
          >
            {SUB_FILTERS.map((filter) => {
              const isSelected = subFilter === filter.key;
              return (
                <TouchableOpacity
                  key={filter.key}
                  onPress={() => {
                    hapticLight();
                    setSubFilter(filter.key);
                  }}
                  style={tw.style(
                    `px-3.5 py-1.5 rounded-full border`,
                    isSelected
                      ? `bg-blue-950/60 border-blue-500`
                      : `bg-neutral-900 border-neutral-800`
                  )}
                  activeOpacity={0.7}
                >
                  <Text
                    style={tw.style(
                      `text-xs font-semibold`,
                      isSelected ? `text-blue-400 font-bold` : `text-neutral-400`
                    )}
                  >
                    {filter.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      )}

      {/* Error Toast if present */}
      {activeError && (
        <ToastComponent
          type="error"
          title="Errore di caricamento"
          message={activeError.message}
          position="bottom"
        />
      )}

      {/* Main Content Area */}
      <View style={tw`flex-1 bg-neutral-900`}>
        {isActiveLoading ? (
          <View style={tw`flex-1 justify-center items-center py-20`}>
            <ActivityIndicator size="large" color="#3B82F6" />
            <Text style={tw`text-gray-400 text-sm mt-3 font-medium`}>
              Caricamento in corso...
            </Text>
          </View>
        ) : (
          <ScrollView
            contentContainerStyle={tw`pb-12 pt-2`}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                tintColor="#60A5FA"
                colors={["#3B82F6"]}
              />
            }
          >
            {/* Empty State for the entire active tab */}
            {isTabEmpty && (
              <View style={tw`flex-1 items-center justify-center py-16 px-6`}>
                <View
                  style={tw`w-20 h-20 rounded-full bg-neutral-800/80 items-center justify-center mb-4 border border-neutral-700/60`}
                >
                  <MaterialCommunityIcons
                    name={
                      activeTab === "favorites"
                        ? "heart-broken-outline"
                        : activeTab === "watch_later"
                        ? "bookmark-outline"
                        : "eye-off-outline"
                    }
                    size={38}
                    color="#9CA3AF"
                  />
                </View>
                <Text
                  style={tw.style(
                    `text-[#E7EFFF] text-2xl font-bold uppercase mb-1.5`,
                    { fontFamily: "Oswald_700Bold" }
                  )}
                >
                  {activeTab === "favorites"
                    ? "Nessun Preferito"
                    : activeTab === "watch_later"
                    ? "Nessun Titolo Salvato"
                    : "Nessun Contenuto Visto"}
                </Text>
                <Text style={tw`text-gray-400 text-sm text-center max-w-xs mb-6 font-medium leading-5`}>
                  {activeTab === "favorites"
                    ? "Aggiungi film, serie e anime ai tuoi preferiti toccando l'icona del cuore."
                    : activeTab === "watch_later"
                    ? "Salva i titoli che vuoi vedere più tardi per ritrovarli facilmente in questa lista."
                    : "I film e gli episodi che guardi compariranno automaticamente in questa sezione."}
                </Text>
                <TouchableOpacity
                  onPress={() => {
                    hapticLight();
                    router.push("/(tabs)/explore");
                  }}
                  style={tw`flex-row items-center bg-blue-600 px-6 py-3 rounded-full shadow-lg active:bg-blue-700`}
                  activeOpacity={0.8}
                >
                  <MaterialCommunityIcons
                    name="compass-outline"
                    size={18}
                    color="#FFFFFF"
                    style={tw`mr-2`}
                  />
                  <Text style={tw`text-white text-sm font-bold uppercase tracking-wider`}>
                    Esplora il catalogo
                  </Text>
                </TouchableOpacity>
              </View>
            )}

            {/* Empty state when subFilter has no matches */}
            {noSubFilterResults && (
              <View style={tw`py-16 items-center px-6`}>
                <Text style={tw`text-neutral-400 text-base font-medium text-center mb-3`}>
                  Nessun {subFilter === "film" ? "film" : subFilter === "serietv" ? "serie tv" : "anime"} in questa lista.
                </Text>
                <TouchableOpacity
                  onPress={() => {
                    hapticLight();
                    setSubFilter("all");
                  }}
                  style={tw`bg-neutral-800 px-4 py-2 rounded-full border border-neutral-700`}
                >
                  <Text style={tw`text-blue-400 text-xs font-semibold`}>
                    Mostra tutti i contenuti
                  </Text>
                </TouchableOpacity>
              </View>
            )}

            {/* Film List */}
            {shouldShowFilm && (
              <ListMedia
                titolo={titles.film}
                watched={activeTab === "watched"}
                content={activeData?.film}
              />
            )}

            {/* Serie TV List */}
            {shouldShowSerie && (
              <ListMedia
                titolo={titles.serietv}
                watched={activeTab === "watched"}
                content={activeData?.serietv}
              />
            )}

            {/* Anime List */}
            {shouldShowAnime && (
              <ListMedia
                titolo={titles.anime}
                watched={activeTab === "watched"}
                content={activeData?.anime}
              />
            )}
          </ScrollView>
        )}
      </View>
    </SafeAreaView>
  );
};

export default MyListsScreen;