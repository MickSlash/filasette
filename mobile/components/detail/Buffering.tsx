import { View, Text, Platform } from 'react-native';
import tw from 'twrnc';
import LottieView from 'lottie-react-native';
import LoadingAsset from "../../assets/animations/loader2.json";

interface BufferingProps {
  bufferPercentage?: number;
}

const Buffering = ({ bufferPercentage = 0 }: BufferingProps) => {
  const showPercentage = Platform.OS === 'ios' && bufferPercentage > 0;
  
  return (
    <View style={tw `flex-1 justify-center items-center w-full h-full z-20 bg-zinc-950 bg-opacity-70`}>
      <View style={tw `z-50 -mt-20`}>
      <LottieView
        source={LoadingAsset}
        autoPlay
        loop
        resizeMode='cover'
        style={tw `w-60 h-60`}
      />
      <Text style={tw `text-white text-center text-base font-bold tracking-wider -mt-10`}>
        {showPercentage ? `Caricamento... ${Math.round(bufferPercentage)}%` : 'Caricamento...'}
      </Text>
      </View>
    </View>
  )
}

export default Buffering