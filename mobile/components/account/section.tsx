import { Text, View } from "react-native";
import tw from "twrnc";

const Section = ({ title, children }: { title: string, children: React.ReactNode }) => (
    <View style={tw`mb-4`}>
      <Text style={tw`text-lg font-semibold mb-2 text-white`}>{title}</Text>
      <View style={tw`pl-4`}>{children}</View>
    </View>
);

export default Section;