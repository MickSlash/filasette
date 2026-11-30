import React, { useEffect, useMemo, useCallback } from 'react';
import { ViewStyle } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  withRepeat,
  withSequence,
  runOnJS,
  Easing,
} from 'react-native-reanimated';

interface AnimatedViewProps {
  children?: React.ReactNode;
  from?: {
    opacity?: number;
    scale?: number;
    translateY?: number;
    translateX?: number;
  };
  animate?: {
    opacity?: number;
    scale?: number;
    translateY?: number;
    translateX?: number;
  };
  exit?: {
    opacity?: number;
    scale?: number;
    translateY?: number;
    translateX?: number;
  };
  transition?: {
    type?: 'timing' | 'spring';
    duration?: number;
    delay?: number;
    loop?: boolean;
    repeatReverse?: boolean;
  };
  style?: ViewStyle;
  onAnimationComplete?: () => void;
}

const AnimatedView = ({
  children,
  from = {},
  animate = {},
  exit,
  transition = {},
  style,
  onAnimationComplete,
}: AnimatedViewProps) => {
  const opacity = useSharedValue(from.opacity ?? 1);
  const scale = useSharedValue(from.scale ?? 1);
  const translateY = useSharedValue(from.translateY ?? 0);
  const translateX = useSharedValue(from.translateX ?? 0);

  const {
    type = 'timing',
    duration = 300,
    delay = 0,
    loop = false,
    repeatReverse = false,
  } = transition;

  const animateToValue = useCallback(
    (
      sharedValue: Animated.SharedValue<number>,
      toValue: number
    ) => {
      const config = {
        duration,
        easing: Easing.bezier(0.4, 0, 0.2, 1),
      };

      if (loop) {
        sharedValue.value = withRepeat(
          withTiming(toValue, config),
          -1,
          repeatReverse
        );
      } else {
        sharedValue.value = withTiming(toValue, config, (finished) => {
          if (finished && onAnimationComplete) {
            runOnJS(onAnimationComplete)();
          }
        });
      }
    },
    [duration, loop, repeatReverse, onAnimationComplete]
  );

  const animateValues = useMemo(
    () => ({
      opacity: animate?.opacity,
      scale: animate?.scale,
      translateY: animate?.translateY,
      translateX: animate?.translateX,
    }),
    [animate?.opacity, animate?.scale, animate?.translateY, animate?.translateX]
  );

  useEffect(() => {
    const timeout = setTimeout(() => {
      if (animateValues.opacity !== undefined) {
        animateToValue(opacity, animateValues.opacity);
      }
      if (animateValues.scale !== undefined) {
        animateToValue(scale, animateValues.scale);
      }
      if (animateValues.translateY !== undefined) {
        animateToValue(translateY, animateValues.translateY);
      }
      if (animateValues.translateX !== undefined) {
        animateToValue(translateX, animateValues.translateX);
      }
    }, delay);

    return () => clearTimeout(timeout);
  }, [animateValues, delay, animateToValue, opacity, scale, translateY, translateX]);

  const animatedStyle = useAnimatedStyle(() => {
    return {
      opacity: opacity.value,
      transform: [
        { scale: scale.value },
        { translateY: translateY.value },
        { translateX: translateX.value },
      ],
    };
  });

  return (
    <Animated.View style={[animatedStyle, style]}>
      {children}
    </Animated.View>
  );
};

export default AnimatedView;