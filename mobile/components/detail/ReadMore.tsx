import { memo, useCallback, useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import tw from "twrnc";
import { LinearGradient } from "expo-linear-gradient";

interface ReadMoreProps {
  descrizione: string;
  screenWidth: number;
  screenHeight: number;
}

const ReadMore = ({
  descrizione,
  screenWidth,
  screenHeight,
}: ReadMoreProps) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const toggleExpansion = useCallback(() => {
    setIsExpanded((prev) => !prev);
  }, []);
  const memoizedDescrizione = useMemo(() => descrizione, [descrizione]);
  const memoizedToggleExpansion = useCallback(toggleExpansion, []);
  const textStyle = tw.style(`text-neutral-50 px-4 my-4 text-lg`, { fontFamily: "Inter_300Light" });
  const pressableStyle = tw`p-4 bg-neutral-800 rounded-lg border-2 border-neutral-700`;
  const textStyle2 = tw`text-neutral-100 font-semibold uppercase text-center`;
  return (
    <View style={tw`my-4 relative`} key={memoizedDescrizione}>
      <Text style={textStyle} numberOfLines={isExpanded ? undefined : 4}>
        {memoizedDescrizione}
      </Text>
      {!isExpanded && (
        <LinearGradient
          colors={[
            "transparent",
            "rgba(23, 23, 23, 0.8)",
            "rgba(23, 23, 23, 1)",
          ]}
          style={{
            width: screenWidth,
            height: screenHeight * 0.125,
            position: "absolute",
            bottom: 0,
          }}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
        />
      )}
      <View style={tw`w-full px-3`}>
        <Pressable style={pressableStyle} onPress={memoizedToggleExpansion}>
          <Text style={textStyle2}>
            {isExpanded ? "Mostra Meno" : "Mostra Tutto"} 
          </Text>
        </Pressable>
      </View>
    </View>
  );
};

export default memo(ReadMore);
