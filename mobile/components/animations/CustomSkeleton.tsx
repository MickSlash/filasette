import React from 'react';
import { View, ViewStyle } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withTiming,
  interpolate,
} from 'react-native-reanimated';
import { useEffect } from 'react';

interface CustomSkeletonProps {
  width: number;
  height: number;
  radius?: 'square' | 'round';
  backgroundColor?: string;
  colorMode?: 'light' | 'dark';
  style?: ViewStyle;
}

const CustomSkeleton = ({
  width,
  height,
  radius = 'square',
  backgroundColor = '#D4D4D4',
  colorMode = 'dark',
  style,
}: CustomSkeletonProps) => {
  const shimmerTranslate = useSharedValue(-width);

  useEffect(() => {
    shimmerTranslate.value = withRepeat(
      withTiming(width, {
        duration: 1000,
      }),
      -1,
      false
    );
  }, [shimmerTranslate, width]);

  const animatedStyle = useAnimatedStyle(() => {
    return {
      transform: [
        {
          translateX: shimmerTranslate.value,
        },
      ],
    };
  });

  const shimmerStyle = useAnimatedStyle(() => {
    return {
      opacity: interpolate(
        shimmerTranslate.value,
        [-width, 0, width],
        [0, 0.5, 0]
      ),
    };
  });

  const baseColor = colorMode === 'dark' ? '#374151' : backgroundColor;
  const shimmerColor = colorMode === 'dark' ? '#4B5563' : '#E5E5E5';
  const borderRadius = radius === 'round' ? Math.min(width, height) / 2 : 12;

  return (
    <View
      style={[
        {
          width,
          height,
          backgroundColor: baseColor,
          borderRadius,
          overflow: 'hidden',
        },
        style,
      ]}
    >
      <Animated.View
        style={[
          {
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: shimmerColor,
          },
          animatedStyle,
          shimmerStyle,
        ]}
      />
    </View>
  );
};

export default CustomSkeleton;