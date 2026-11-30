import { memo, useCallback } from "react";
import { Text, View } from "react-native";
import CardThumbnail from "./CardThumbnail";
import { ContinueWatching, ListMediaProps, MediaCard } from "../types/types";
import { FlashList } from "@shopify/flash-list";
import { getOptimizedListProps } from "../utils/performanceOptimizations";
import tw from "twrnc";

const ListMedia = ({ titolo, content, fetchData, list, watched, style }: ListMediaProps) => {
  const renderItem = useCallback(
    ({ item }: { item: MediaCard | ContinueWatching }) => {
      return <CardThumbnail item={item} list={list} watched={watched} />;
    },
    [list, watched]
  );

  const keyExtractor = useCallback(
    (item: MediaCard | ContinueWatching) => {
      if (list) {
        return `${(item as ContinueWatching).href}`;
      }
      return `${(item as MediaCard).absolute_url}`;
    },
    [list]
  );

  if (!content) return null;
  return (
    <View style={tw `${style}`}>
      {content.length > 0 && (
        <>
          <Text
            style={tw.style(`text-[#E7EFFF] text-2xl uppercase p-[10]`, {fontFamily: 'Oswald_700Bold'})}
          >
            {titolo}
          </Text>
          <View style={tw`flex flex-grow flex-row`}>
            <FlashList
              onEndReachedThreshold={5}
              overScrollMode={list ? "never" : "auto"}
              onEndReached={fetchData}
              data={content as (MediaCard | ContinueWatching)[]}
              renderItem={renderItem}
              horizontal={true}
              showsHorizontalScrollIndicator={false}
              estimatedItemSize={156}
              keyExtractor={keyExtractor}
              {...getOptimizedListProps()}
            />
          </View>
        </>
      )}
    </View>
  );
};

export default memo(ListMedia);