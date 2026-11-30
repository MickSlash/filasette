import tw from 'twrnc';
import ScreenComponent from './ScreenComponent';
import { ActivityIndicator, Text } from 'react-native';

function LoadingIndicator({ visible = false }) {
  if (!visible) return null;

  return (
    <ScreenComponent>
      <ActivityIndicator size="large" color="#FFB547" style={tw`mt-16`} />
      <Text style={tw`text-[#E7EFFF] w-full z-10 text-center mt-4`}>
        Caricamento...
      </Text>
    </ScreenComponent>
  )
}

export default LoadingIndicator;
