import React from "react";
import { Text, View } from "react-native";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import tw from "twrnc";

interface PremiumBadgeProps {
  size?: "sm" | "md";
  style?: any;
}

// Badge mostrato sul profilo degli abbonati Premium (campo `premium` dell'API)
const PremiumBadge = ({ size = "sm", style }: PremiumBadgeProps) => {
  const small = size === "sm";
  return (
    <View
      accessibilityLabel="Abbonato Premium"
      style={[
        tw`flex-row items-center self-start bg-amber-500/15 border border-amber-400/50 rounded-full`,
        small ? tw`px-2 py-0.5` : tw`px-3 py-1`,
        style,
      ]}
    >
      <MaterialCommunityIcons name="crown" size={small ? 12 : 15} color="#FBBF24" style={tw`mr-1`} />
      <Text style={[tw`text-amber-300 font-bold uppercase tracking-wider`, small ? tw`text-[10px]` : tw`text-xs`]}>
        Premium
      </Text>
    </View>
  );
};

export default PremiumBadge;
