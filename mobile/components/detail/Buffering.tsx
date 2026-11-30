import { ActivityIndicator, View, Text, Platform } from 'react-native';
import tw from 'twrnc';

interface BufferingProps {
  bufferPercentage?: number;
}

const Buffering = ({ bufferPercentage = 0 }: BufferingProps) => {
  const showPercentage = Platform.OS === 'ios' && bufferPercentage > 0;

  return (
    <View style={tw `flex-1 justify-center items-center w-full h-full z-20 bg-zinc-950 bg-opacity-70`}>
      <View style={tw `z-50 items-center`}>
        <ActivityIndicator size="large" color="#FFB547" />
        <Text style={tw `text-white text-center text-base font-bold tracking-wider mt-4`}>
          {showPercentage ? `Caricamento... ${Math.round(bufferPercentage)}%` : 'Caricamento...'}
        </Text>
      </View>
    </View>
  )
}

export default Buffering
