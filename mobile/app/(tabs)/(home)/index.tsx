import { memo, useCallback } from "react";
import { FlatList, Pressable, SafeAreaView, ScrollView, View } from "react-native";
import { Image } from "expo-image";
import ContinueWatching from "../../../components/ContinueWatching";
import LastestMedia from "../../../components/LastestMedia";
import MediaGenresList from "../../../components/MediaGenresList";
import PopularMedia from "../../../components/PopularMedia";
import { StatusBar } from "expo-status-bar";
import Entypo from "@expo/vector-icons/Entypo";
import tw from "twrnc";
import { useRouter } from "expo-router";



const HomeScreen = memo(() => {
  const router = useRouter();

  const renderHeader = useCallback(
    () => (
      <SafeAreaView style={tw `w-full ios:mb-2 android:mt-6 android:pt-4 border-b border-neutral-700`}>
        <StatusBar hidden />
        <View style={tw `flex-row justify-between items-center mx-4`} >
          <Image source={require("../../../assets/brand/filasette-logo.svg")} contentFit="contain" style={{ width: 200, height: 60 }} />
          <Pressable onPress={() => router.navigate("/(media)/search")} >
            <Entypo name="magnifying-glass" size={32} color="white" />
          </Pressable>
        </View>
      </SafeAreaView>
    ),
    [router]
  );

  return (
    <View style={tw `bg-neutral-900 flex-1`} >
      {renderHeader()}
      <FlatList
        data={[
          { component: <ContinueWatching /> },
          { component: <LastestMedia /> },
          { component: <PopularMedia /> },
          { component: <MediaGenresList /> },
        ]}
        keyExtractor={(item, index) => index.toString()}
        renderItem={({ item }) => item.component}
        contentContainerStyle={{ paddingBottom: 20 }}
      />
    </View>
  );
});

export default HomeScreen;

