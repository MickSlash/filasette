import React from 'react';
import { Platform, View, TouchableOpacity, StyleProp, ViewStyle, Alert } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import ExpoAirplayView, { isAirPlayNativeAvailable } from '../modules/expo-airplay/src/ExpoAirplayView';

import { hapticLight } from '../utils/haptics';

interface AirPlayButtonProps {
  style?: StyleProp<ViewStyle>;
  tintColor?: string;
  activeTintColor?: string;
  size?: number;
  isActive?: boolean;
}

export const AirPlayButton: React.FC<AirPlayButtonProps> = ({
  style,
  tintColor = '#FFFFFF',
  activeTintColor = '#00D4FF',
  size = 24,
  isActive = false,
}) => {
  if (Platform.OS !== 'ios') {
    return null;
  }

  const nativeAvailable = isAirPlayNativeAvailable();

  if (nativeAvailable) {
    return (
      <View style={[{ width: 44, height: 44, justifyContent: 'center', alignItems: 'center' }, style]}>
        <ExpoAirplayView
          prioritizesVideoDevices={true}
          tintColor={isActive ? activeTintColor : tintColor}
          activeTintColor={activeTintColor}
          style={{ width: 44, height: 44 }}
        />
      </View>
    );
  }

  // Fallback button showing the native AirPlay icon if native module is not yet compiled
  const handleFallbackPress = () => {
    hapticLight();
    Alert.alert(
      "AirPlay",
      "Per trasmettere con AirPlay ad Apple TV o Smart TV:\n\n1. Scorri dall'angolo in alto a destra per aprire il Centro di Controllo iOS.\n2. Tocca l'icona AirPlay.\n3. Seleziona il dispositivo desiderato.",
      [{ text: "OK" }]
    );
  };

  return (
    <TouchableOpacity
      onPress={handleFallbackPress}
      style={[{ width: 44, height: 44, justifyContent: 'center', alignItems: 'center' }, style]}
      accessibilityLabel="AirPlay"
    >
      <MaterialIcons
        name="airplay"
        size={size}
        color={isActive ? activeTintColor : tintColor}
      />
    </TouchableOpacity>
  );
};

export default AirPlayButton;
