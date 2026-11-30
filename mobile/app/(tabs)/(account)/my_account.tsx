import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "../../../auth/useAuth";
import {
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { Image } from "expo-image";
import { TouchableOpacity } from "react-native";
import Entypo from "@expo/vector-icons/Entypo";
import optionsData from "../../../services/options";
import tw from "twrnc";
import { useRouter } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { LinearGradient } from "expo-linear-gradient";
import PremiumBadge from "../../../components/PremiumBadge";

const AccountScreen = () => {
  const { user, logout } = useAuth();
  const router = useRouter();

  if (!user) return null;

  return (
    <ScrollView
      contentContainerStyle={{ paddingBottom: 20 }}
      showsVerticalScrollIndicator={false}
      style={tw`bg-neutral-900 flex-1`}
    >
      {/* TODO: Custom Header */}
      {/* <SafeAreaView style={tw `w-full absolute z-20 flex-row justify-between items-center px-4`}>
            <Pressable style={tw `bg-red-600 w-10 h-10 rounded-xl`} onPress={() => navigation.goBack()}>
                    <Ionicons
                        name="chevron-back-sharp"
                        size={32}
                        color="white"
                    />
                    </Pressable>
         </SafeAreaView> */}
      {/* <Text style={tw `text-white text-3xl font-bold tracking-wider`}>
                    Il mio account
                </Text> */}
      <View style={tw`w-full relative`}>
        <Image
          source={user!.background_image}
          contentFit="fill"
          style={tw`w-full h-70 z-0 opacity-50`}
        />
        <View style={tw`w-full flex-row pl-5 absolute top-2/3 z-20`}>
          <TouchableOpacity
            style={{
              shadowColor: "gray",
              shadowRadius: 40,
              shadowOffset: {
                width: 0,
                height: 5,
              },
              shadowOpacity: 1,
            }}
            onPress={() => router.push("/avatar")}
          >
            <Image
              source={user!.immagine_profilo}
              contentFit="cover"
              style={tw`w-40 h-40 rounded-full`}
            />
          </TouchableOpacity>
          <View style={tw`flex-1 flex-col mt-8 pl-3`}>
            <Text
              style={tw`w-full text-white text-xl font-semibold tracking-wide`}
              adjustsFontSizeToFit={true}
              numberOfLines={1}
            >
              {user!.user}
            </Text>
            {user!.premium && <PremiumBadge style={tw`mb-1`} />}
            <View style={tw`flex-row items-center`}>
              <View
                style={tw`w-4 h-4 border rounded-md border-gray-400 flex-row items-center justify-center`}
              >
                <Ionicons
                  name="checkmark-outline"
                  size={10}
                  color={"#E7EFFF"}
                />
              </View>
              <Text style={tw`ml-1 text-gray-400 text-sm`}>
                {user!.is_online ? "Online" : "Offline"}
              </Text>
            </View>
          </View>
        </View>
        <LinearGradient
          colors={["rgba(23,23,23,0)", "rgba(23,23,23,1)"]}
          style={tw`w-full h-10 absolute bottom-0 z-10`}
        />
      </View>
      <SafeAreaView style={tw`flex-1 px-3`}>
        {/* Sezione Account e Opzioni */}
        <View style={tw`mt-10`}>
          {optionsData.map((item) => (
            <View key={item.category}>
              <Text style={tw`text-neutral-400 pl-3 mt-10 font-semibold`}>
                {item.category}
              </Text>
              {item.title.map((title) => (
                <Pressable
                  onPress={() => {
                    // @ts-ignore
                    router.push(`/(tabs)/(account)/${title.screen}`);
                  }}
                  key={title.name}
                >
                  <View
                    style={tw`w-full border-b border-zinc-500 flex-row items-center justify-between pl-3 mt-3`}
                  >
                    <Text
                      key={title.name}
                      style={tw`text-white py-2 text-xl font-semibold tracking-wide`}
                    >
                      {title.name}
                    </Text>
                    <Entypo
                      name="chevron-small-right"
                      size={24}
                      color="white"
                    />
                  </View>
                </Pressable>
              ))}
            </View>
          ))}
        </View>
        <Pressable
          style={tw`p-4 mt-8 bg-neutral-600 bg-opacity-40   rounded-md`}
          onPress={logout}
        >
          <Text
            style={tw`text-center text-white font-bold text-base tracking-wide shadow`}
          >
            Disconnettiti
          </Text>
        </Pressable>
      </SafeAreaView>
    </ScrollView>
  );
};

export default AccountScreen;
