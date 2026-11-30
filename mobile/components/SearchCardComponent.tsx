import { View, Text, TouchableOpacity } from 'react-native'
import { Image } from 'expo-image'
import tw from 'twrnc'
import { useRouter } from 'expo-router';
import Octicons from '@expo/vector-icons/Octicons'

interface ItemProps {
    id: string;
    url: string;
    immagine_poster?: string;
    immagine_background?: string;
    titolo?: string;
    durata?: string;
    voto?: number;
}

interface RootProps {
    item: ItemProps;
}

const SearchCardComponent = ({
    item
}: RootProps) => {
    const router = useRouter();
const isSeries = item?.url?.includes("/serietv/") || item?.url?.includes("/anime/");
  // GET /api/cerca/ restituisce solo il poster
  const backgroundUri = item.immagine_background || item.immagine_poster;
  return (
    <TouchableOpacity key={item.id} onPress={() =>
      router.push({
        pathname: "/(tabs)/(home)/[routeData]",
        params: { routeData: item.url },
      })
    }>
      <View style={tw`flex-row pl-4 mb-4`}>
        <Image contentFit='cover' source={{ uri: backgroundUri }} recyclingKey={backgroundUri} transition={200} style={tw`w-42 h-24 mr-4 rounded-lg`} />
                <View style={tw`flex-1`}>
                    <Text numberOfLines={1} ellipsizeMode="tail" style={tw`text-white text-xl font-semibold tracking-wide overflow-hidden`}>{item.titolo}</Text>
                    <Text style={tw`text-gray-400 text-sm font-semibold tracking-wide`}>{item.durata}</Text>
                    <View style={tw`flex-row items-center mt-2`}>
                    <Text style={tw`text-white text-base font-semibold tracking-wide`}>
                    {item.voto}
                    </Text>
                    <Octicons style={tw`ml-1`} name="star-fill" size={18} color="gold" />
                    </View>
                    {isSeries && <Text style={tw`text-sky-400 text-sm font-semibold tracking-wide`}>Serie</Text>}
                </View>
            </View>
        </TouchableOpacity>
    )
}

export default SearchCardComponent