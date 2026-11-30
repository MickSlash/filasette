import { useNavigation } from 'expo-router'
import { View, Text, TextInput, Pressable, FlatList } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import tw from 'twrnc'
import { useEffect, useState } from 'react'
import useLiveSearch from '../../hooks/useLiveSearch'
import SearchCardComponent from '../../components/SearchCardComponent'
import Ionicons from '@expo/vector-icons/Ionicons'
import Octicons from '@expo/vector-icons/Octicons'

const useDebouncedValue = (inputValue: string, delay: number) => {
  const [debouncedValue, setDebouncedValue] = useState(inputValue);

  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedValue(inputValue);
    }, delay);

    return () => {
      clearTimeout(handler);
    };
  }, [inputValue, delay]);

  return debouncedValue;
};

const Search = () => {
  const navigation = useNavigation();
  const [search, setSearch] = useState('');
  const debouncedSearchTerm = useDebouncedValue(search, 500);

  const {
    data: liveResults,
    isFetching,
    isError,
  } = useLiveSearch(debouncedSearchTerm);

  // L'API risponde {"data": [...]}: estrae l'array interno
  const rawResults = liveResults && typeof liveResults === 'object' && !Array.isArray(liveResults) && 'data' in liveResults
    ? (liveResults as { data: unknown }).data
    : liveResults;
  const results = typeof rawResults === 'string' || !Array.isArray(rawResults) ? [] : rawResults;
  const isLoading = isFetching && search.length > 0;

  return (
    <View style={tw`flex-1 bg-black`}>
      <SafeAreaView style={tw`w-full pt-5 android:pb-6 ios:pb-2 border-b border-gray-900`}>
        <View style={tw`flex-row justify-between items-center px-4`}>
          <View style={tw`flex-row items-center w-4/5 h-10 rounded-lg bg-[#d9dbda] bg-opacity-10`}>
            <Ionicons name="search-sharp" size={24} color="gray" style={tw`ml-1`} />
            <TextInput value={search} onChangeText={(text) => setSearch(text)} placeholderTextColor={'#7b7b8b'} placeholder='Cosa vuoi guardare?' style={tw`flex-1 text-white font-bold ml-2 text-base`} />
            {search.length > 0 &&
              <Pressable onPress={() => setSearch('')}>
                <Octicons name="x-circle-fill" size={20} color="gray" style={tw`mx-4`} />
              </Pressable>
            }
          </View>
          <Pressable onPress={() => navigation.goBack()}>
            <Text style={tw`text-[#E7EFFF] text-lg font-bold`}>
              Annulla
            </Text>
          </Pressable>
        </View>
      </SafeAreaView>
      {isLoading && (
        <View style={tw`mt-10 items-center`}>
          <Text style={tw`text-white text-lg`}>Ricerca in corso...</Text>
        </View>
      )}
      {isError && search.length > 0 && !isLoading && (
        <View style={tw`mt-10 items-center`}>
          <Text style={tw`text-red-400 text-lg`}>Errore durante la ricerca...</Text>
        </View>
      )}
      {results.length === 0 && search.length > 0 && !isLoading && !isError ? (
        <Text style={tw`text-white text-center mt-20`}>Nessun risultato trovato...</Text>
      ) : null}
      <FlatList
        style={tw`pt-5`}
        data={results}
        renderItem={({ item }) => <SearchCardComponent item={item} />}
        keyExtractor={(item) => `${item.id}`}
      />
    </View>

  )
}

export default Search