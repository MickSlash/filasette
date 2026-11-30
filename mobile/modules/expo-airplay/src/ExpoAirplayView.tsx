import { requireNativeViewManager, requireOptionalNativeModule } from 'expo-modules-core';
import * as React from 'react';
import { ViewProps, ColorValue, Platform } from 'react-native';

export interface ExpoAirplayViewProps extends ViewProps {
  prioritizesVideoDevices?: boolean;
  tintColor?: ColorValue | string;
  activeTintColor?: ColorValue | string;
}

export const isAirPlayNativeAvailable = (): boolean => {
  if (Platform.OS !== 'ios') return false;
  try {
    const nativeModule = requireOptionalNativeModule('ExpoAirplay');
    return nativeModule !== null;
  } catch {
    return false;
  }
};

let NativeView: React.ComponentType<ExpoAirplayViewProps> | null = null;

export default function ExpoAirplayView(props: ExpoAirplayViewProps) {
  if (Platform.OS !== 'ios') {
    return null;
  }

  if (!NativeView) {
    try {
      NativeView = requireNativeViewManager('ExpoAirplay');
    } catch {
      return null;
    }
  }

  return <NativeView {...props} />;
}
