import { InteractionManager, Platform } from 'react-native';

/**
 * Performance optimizations utility functions
 */

/**
 * Delay execution until interactions are complete
 * Useful for expensive operations after navigation
 */
export const runAfterInteractions = (callback: () => void): void => {
  InteractionManager.runAfterInteractions(callback);
};

/**
 * Debounce function calls
 * Useful for search inputs, scroll events, etc.
 */
export const debounce = <T extends (...args: any[]) => any>(
  func: T,
  delay: number
): ((...args: Parameters<T>) => void) => {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  
  return (...args: Parameters<T>) => {
    if (timeoutId) clearTimeout(timeoutId);
    timeoutId = setTimeout(() => func(...args), delay);
  };
};

/**
 * Throttle function calls
 * Useful for scroll events, resize events, etc.
 */
export const throttle = <T extends (...args: any[]) => any>(
  func: T,
  delay: number
): ((...args: Parameters<T>) => void) => {
  let lastExecTime = 0;
  
  return (...args: Parameters<T>) => {
    const currentTime = Date.now();
    
    if (currentTime - lastExecTime >= delay) {
      func(...args);
      lastExecTime = currentTime;
    }
  };
};

/**
 * Memory optimization for large lists
 * Returns optimized FlashList props
 */
export const getOptimizedListProps = () => ({
  removeClippedSubviews: Platform.OS === 'android',
  drawDistance: Platform.OS === 'ios' ? 400 : 250,
});

/**
 * Image optimization props
 * Returns optimized Image props for better performance
 */
export const getOptimizedImageProps = (size?: { width: number; height: number }) => ({
  cachePolicy: 'memory-disk' as const,
  transition: Platform.OS === 'ios' ? 200 : 150,
  priority: 'normal' as const,
  ...(size && {
    contentFit: 'cover' as const,
    source: { 
      width: size.width, 
      height: size.height 
    }
  })
});

/**
 * Advanced image cache management
 */
export const ImageCacheManager = {
  /**
   * Get optimized image source with WebP fallback
   */
  getOptimizedSource: (uri: string, size?: { width: number; height: number }) => {
    if (!uri) return null;
    
    // Try WebP first, fallback to original
    const webpUri = uri.includes('.jpg') || uri.includes('.jpeg') || uri.includes('.png') 
      ? uri.replace(/\.(jpg|jpeg|png)$/i, '.webp')
      : uri;
    
    return {
      uri: webpUri,
      width: size?.width,
      height: size?.height,
      headers: {
        'Accept': 'image/webp,image/jpeg,image/png,*/*'
      }
    };
  },

  /**
   * Preload critical images
   */
  preloadImages: async (uris: string[]) => {
    const { Image } = await import('expo-image');
    const preloadPromises = uris.slice(0, 5).map(uri => // Limit to 5 images
      Image.prefetch(uri, { cachePolicy: 'memory-disk' })
    );
    
    try {
      await Promise.allSettled(preloadPromises);
    } catch (error) {
      if (__DEV__) {
        console.warn('Image preload failed:', error);
      }
    }
  },

  /**
   * Clear image cache when memory is low
   */
  clearCache: async () => {
    try {
      const { Image } = await import('expo-image');
      await Image.clearMemoryCache();
      if (__DEV__) {
        console.log('🧹 Image cache cleared');
      }
    } catch (error) {
      if (__DEV__) {
        console.warn('Cache clear failed:', error);
      }
    }
  }
};

/**
 * Video optimization props
 * Returns optimized Video props for better performance
 */
export const getOptimizedVideoProps = () => ({
  shouldPlay: false,
  isLooping: false,
  isMuted: true,
  resizeMode: 'contain' as const,
  useNativeControls: false,
  progressUpdateIntervalMillis: 500,
});

/**
 * Check if device has low memory
 * Useful for conditional rendering of heavy components
 */
export const isLowMemoryDevice = (): boolean => {
  // React Native doesn't expose memory info directly
  // Use platform-specific heuristics
  if (Platform.OS === 'ios') {
    // iOS devices with < 3GB RAM typically have performance issues
    return false; // Would need native module to check actual RAM
  } else {
    // Android heuristics based on known low-end devices
    return false; // Would need native module to check actual RAM
  }
};

/**
 * Optimize bundle size by lazy loading heavy components
 */
export const createLazyComponent = <T extends React.ComponentType<any>>(
  importFunc: () => Promise<{ default: T }>
) => {
  const React = require('react');
  return React.lazy(importFunc);
};

/**
 * Performance monitoring utilities
 */
export const performanceMonitor = {
  startTiming: (label: string) => {
    if (__DEV__) {
      console.time(label);
    }
  },
  
  endTiming: (label: string) => {
    if (__DEV__) {
      console.timeEnd(label);
    }
  },
  
  markRender: (componentName: string) => {
    if (__DEV__) {
      console.log(`🎭 ${componentName} rendered at ${Date.now()}`);
    }
  }
};