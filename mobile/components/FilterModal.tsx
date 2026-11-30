import React, { useMemo, useCallback } from "react";
import { Modal, Pressable, ScrollView, Text, View, useWindowDimensions } from "react-native";
import tw from "twrnc";
import { Slider } from '@miblanchard/react-native-slider';
import { useGenresType } from "../hooks/getGenresType";
import Octicons from "@expo/vector-icons/Octicons";
import AntDesign from "@expo/vector-icons/AntDesign";

interface Props {
  onSelectGenres: (genres: string[]) => void;
  onSelectOrderBy: (orderBy: string) => void;
  onRating: (rating: number) => void;
  onClose: () => void;
  selectedGenres: string[];
  rating: number;
  orderBy: string;
  visible: boolean;
  media_type: "film" | "serietv" | "anime";
}

const FilterModal = ({ onSelectGenres, onSelectOrderBy, onRating, onClose, selectedGenres, rating, orderBy, visible, media_type }: Props) => {
  const { width, height } = useWindowDimensions();
  const { data: list_genres, isLoading } = useGenresType(media_type);

  const orderby_options = useMemo(() => [
    { value: "-voto", label: "Dal Migliore" },
    { value: "voto", label: "Dal Peggiore" },
    { value: "-titolo", label: "Ordine Z-A" },
    { value: "titolo", label: "Ordine A-Z" },
    { value: "-data_uscita", label: "Dal Più Recente" },
    { value: "data_uscita", label: "Dal Meno Recente" },
    { value: "popular", label: "Più Popolari" },
    { value: "-popular", label: "Meno Popolari" },
  ], []);

  const handleGenrePress = useCallback((genre: string) => {
    if (selectedGenres.includes(genre)) {
      onSelectGenres(selectedGenres.filter(selectedGenre => selectedGenre !== genre));
    } else {
      onSelectGenres([...selectedGenres, genre]);
    }
  }, [selectedGenres, onSelectGenres]);

  const renderGenre = useCallback(({ id, genere } : { id: number, genere: string }, index: number) => (
    <Pressable
      key={`${id} ${index}`}
      style={tw`p-2 ${selectedGenres.includes(genere) ? "bg-red-500" : ""}`}
      onPress={() => handleGenrePress(genere)}
    >
      <Text style={tw`text-white text-2xl border-b border-white border-opacity-25`}>
        {genere}
      </Text>
    </Pressable>
  ), [selectedGenres, handleGenrePress]);

  const renderOrderOption = useCallback(({ value, label }: { value: string, label: string }, index: number) => (
    <Pressable
      key={value}
      style={tw`p-2 flex-row justify-between items-center ${orderBy === value ? "bg-red-500" : ""}`}
      onPress={() => onSelectOrderBy(value)}
    >
      <Text style={tw`text-white text-2xl`}>
        {label}
      </Text>
    </Pressable>
  ), [orderBy, onSelectOrderBy]);

  return (
    <Modal
      visible={visible}
      transparent={true}
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={tw`flex-1 bg-black bg-opacity-70 justify-end`}>
        <Pressable style={tw`w-full flex-row justify-end p-4 pt-12`} onPress={onClose}>
          <AntDesign name="closecircle" size={24} color="white" />
        </Pressable>
        <ScrollView style={tw`bg-black flex-1 bg-opacity-95 rounded-t-2xl px-4`}>
          <Text style={tw`text-white text-2xl uppercase tracking-wide mb-3 p-2 font-bold`}>
            Generi:
          </Text>
          <View style={tw`w-full flex-col`}>
            {isLoading && <Text style={tw`text-white text-2xl`}>Caricamento...</Text>}
            {list_genres?.map(renderGenre)}
          </View>
          <Text style={tw`text-white text-2xl my-4 p-2 font-bold`}>
            VOTO: {rating} <Octicons style={tw`ml-1`} name="star-fill" size={18} color="gold" />
          </Text>
          <Slider
            value={rating}
            onValueChange={(value) => onRating(Array.isArray(value) ? value[0] : value)}
            minimumValue={0}
            maximumValue={10}
            step={1}
            thumbTintColor="#00D4FF"
            minimumTrackTintColor="#00D4FF"
          />
          <View style={tw`flex-col gap-2 pb-12`}>
            <Text style={tw`text-white text-2xl my-4 p-2 font-bold`}>
              ORDINAMENTO:
            </Text>
            {orderby_options.map(renderOrderOption)}
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
};

export default React.memo(FilterModal);