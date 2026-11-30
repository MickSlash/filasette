import LottieView from 'lottie-react-native';
import tw from 'twrnc';
import ScreenComponent from './ScreenComponent';
import { Text } from 'react-native';

function LoadingIndicator({ visible = false }) {
  if (!visible) return null;

  return (
    <ScreenComponent>
      <LottieView
        autoPlay
        loop
        source={require('../assets/animations/loader.json')}
        style={{ width: 200, height: 200 }}
      />
      <Text style={tw`text-[#E7EFFF] w-full z-10 text-center -mt-8`}>
        Caricamento...
      </Text>
    </ScreenComponent>
  )
}

export default LoadingIndicator;