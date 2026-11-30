import * as React from "react";
import { View, StyleSheet, BackHandler, Pressable, Text, TouchableOpacity, Animated, Dimensions, Image, Platform, AppState, AppStateStatus, DimensionValue, LayoutChangeEvent, Alert } from "react-native";
import Video, { VideoRef } from 'react-native-video';
import * as ScreenOrientation from "expo-screen-orientation";
import Orientation from "react-native-orientation-locker";
import tw from "twrnc";
import Storetime from "../../services/video/Storetime";
import { useFocusEffect, useLocalSearchParams, useNavigation } from "expo-router";
import { getVideoTime, setVideoTime, VideoTarget } from "../../hooks/setVideoTime";
import Buffering from "../../components/detail/Buffering";
import { StatusBar } from "expo-status-bar";
import { delay } from "../../utils/network_utils";
import ToastComponent from "../../components/ToastComponent";
import { useCallback, useRef, useState, useEffect } from "react";
import { Ionicons, MaterialIcons } from '@expo/vector-icons';
import Slider from '@react-native-community/slider';
import { getOptimizedImageProps, getOptimizedVideoProps, runAfterInteractions } from '../../utils/performanceOptimizations';
import AirPlayButton from '../../components/AirPlayButton';

type StreamingParams = {
  streamingURL: string;
  backgroundPoster: string;
  videoKey?: string;
  object_id: string;
  media_id: string;
  tipo: string;
  speciale?: string;
  titolo: string;
  stagione?: string;
  episodio?: string;
  nomeEpisodio?: string;
  logo?: string;
};

// Titolo con le informazioni della serie: "Titolo - S01:E02 - Nome episodio"
const formatSeriesInfo = (
  titolo: string,
  stagione?: number,
  episodio?: number,
  nomeEpisodio?: string
): string => {
  if (!stagione || !episodio) {
    return titolo; // È un film
  }

  const seasonStr = `S${stagione.toString().padStart(2, '0')}`;
  const episodeStr = `E${episodio.toString().padStart(2, '0')}`;

  if (nomeEpisodio) {
    return `${titolo} - ${seasonStr}:${episodeStr} - ${nomeEpisodio}`;
  }

  return `${titolo} - ${seasonStr}:${episodeStr}`;
};

type VideoState = {
  isLoaded: boolean;
  isPlaying: boolean;
  firstPlay: boolean;
  videoDuration: number;
  id: number | null;
  backButtonVisible: boolean;
  isBuffering: boolean;
  bufferPercentage: number;
  resizeMode: "stretch" | "contain";
  controlsVisible: boolean;
  isFullscreen: boolean;
  isSeeking: boolean;
};

const initialVideoState: VideoState = {
  isLoaded: false,
  isPlaying: true,
  firstPlay: true,
  videoDuration: 0,
  id: null,
  backButtonVisible: true,
  isBuffering: true,
  bufferPercentage: 0,
  resizeMode: "stretch",
  controlsVisible: true,
  isFullscreen: false,
  isSeeking: false,
};

function videoStateReducer(state: VideoState, action: Partial<VideoState>): VideoState {
  return { ...state, ...action };
}

const DEBOUNCE_DELAY = 5000; // 5 secondi: l'API accetta al massimo 40 salvataggi al minuto

export default function Streaming() {
  const navigation = useNavigation();
  const params = useLocalSearchParams<StreamingParams>();
  const videoRef = React.useRef<VideoRef>(null);
  const [videoState, dispatch] = React.useReducer(videoStateReducer, initialVideoState);
  const controlsOpacity = React.useRef(new Animated.Value(1)).current;
  const controlsTimeout = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const singleTapTimeout = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const seekingResetTimeout = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  
  // Posizione di riproduzione gestita via ref per evitare re-render dell'intero schermo ogni secondo
  const positionRef = React.useRef<number>(0);
  const idRef = React.useRef<number | null>(null);
  const progressControlsRef = React.useRef<ProgressControlsHandle>(null);
  
  // Logo del titolo: arriva dall'API (campo `logo`, da TMDB)
  const logoUrl = params.logo || null;

  // Avanzamento sul server (POST /api/progresso/): film, episodio o speciale
  const target = React.useMemo<VideoTarget>(() => ({
    tipo: params.tipo,
    media_id: Number(params.media_id),
    object_id: Number(params.object_id),
    speciale: params.speciale === "true",
  }), [params.tipo, params.media_id, params.object_id, params.speciale]);
  const targetRef = React.useRef<VideoTarget>(target);
  targetRef.current = target;
  const durationRef = React.useRef<number>(0);
  const updateVideoTime = React.useCallback(async (tempo: number) => {
    if (durationRef.current > 0) {
      await setVideoTime(targetRef.current, tempo, durationRef.current);
    }
  }, []);
  
  // App State per resume ottimizzato
  const appState = React.useRef(AppState.currentState);
  const wasBackgrounded = React.useRef(false);
  
  // Double tap per skip
  const lastTap = React.useRef<number>(0);
  const skipAnimationLeft = React.useRef(new Animated.Value(0)).current;
  const skipAnimationRight = React.useRef(new Animated.Value(0)).current;
  
  const isAndroid = Platform.OS === 'android';

  const encodedStreamingUrl = React.useMemo(() => {
    const raw = params.streamingURL ?? '';
    try {
      const encoded = encodeURI(decodeURI(raw));
      console.log('[VideoStreaming] raw URL    :', raw);
      console.log('[VideoStreaming] encoded URL:', encoded);
      return encoded;
    } catch {
      const encoded = encodeURI(raw);
      console.log('[VideoStreaming] raw URL (catch)    :', raw);
      console.log('[VideoStreaming] encoded URL (catch):', encoded);
      return encoded;
    }
  }, [params.streamingURL]);


  const navigateBack = React.useCallback(async () => {
    if (videoState.isLoaded && videoState.isPlaying) {
      videoRef.current?.pause();
    }
    await changeScreenOrientation(true);
    navigation.goBack();
  }, [videoState.isLoaded, videoState.isPlaying, navigation]);

  // Gestione visibilita controlli Netflix-style
  const hideControlsInternal = React.useCallback(() => {
    console.log('[player] hideControlsInternal', { isSeeking: videoState.isSeeking });
    if (videoState.isSeeking) {
      return;
    }
    Animated.timing(controlsOpacity, {
      toValue: 0,
      duration: 200,
      useNativeDriver: true,
    }).start(() => {
      dispatch({ controlsVisible: false });
    });
  }, [videoState.isSeeking, controlsOpacity, dispatch]);
  
  

  const showControls = React.useCallback(() => {
    console.log('[player] showControls');
    if (controlsTimeout.current) {
      clearTimeout(controlsTimeout.current);
      controlsTimeout.current = null;
    }
    dispatch({ controlsVisible: true });
    Animated.timing(controlsOpacity, {
      toValue: 1,
      duration: 200,
      useNativeDriver: true,
    }).start();
  
    controlsTimeout.current = setTimeout(hideControlsInternal, 5000);
  }, [controlsOpacity, hideControlsInternal, dispatch]);

  const hideControls = React.useCallback(() => {
    // Clear any pending auto-hide timeout
    if (controlsTimeout.current) {
      clearTimeout(controlsTimeout.current);
      controlsTimeout.current = null;
    }
    hideControlsInternal();
  }, [hideControlsInternal]);

  const toggleControls = React.useCallback(() => {
    console.log('[player] toggleControls', { visible: videoState.controlsVisible });
    if (videoState.controlsVisible) {
      hideControls();
    } else {
      showControls();
    }
  }, [videoState.controlsVisible, hideControls, showControls]);



  

  // Controlli video
  const togglePlayPause = React.useCallback(() => {
    if (videoState.isPlaying) {
      dispatch({ isPlaying: false });
    } else {
      dispatch({ isPlaying: true });
    }
    showControls();
  }, [videoState.isPlaying, showControls]);

  const toggleFullscreen = React.useCallback(async () => {
    if (videoState.isFullscreen) {
      // Switch to portrait mode
      try {
        await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
      } catch (error) {
      }
      dispatch({ isFullscreen: false, resizeMode: "contain" });
    } else {
      // Switch to landscape mode, allow both orientations
      try {
        await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE);
      } catch (error) {
      }
      dispatch({ isFullscreen: true, resizeMode: "stretch" });
    }
    showControls();
  }, [videoState.isFullscreen, showControls]);

  const [isAirPlayActive, setIsAirPlayActive] = React.useState(false);

  const seekTo = React.useCallback((seconds: number) => {
    videoRef.current?.seek(seconds);
    positionRef.current = seconds;
    progressControlsRef.current?.updatePosition(seconds);
    if (videoState.id !== null) {
      updateVideoTime(seconds);
    }
  }, [videoState.id, updateVideoTime]);

  const skipForward = React.useCallback(() => {
    const newTime = Math.min(positionRef.current + 10, videoState.videoDuration);
    seekTo(newTime);
    showControls();
  }, [videoState.videoDuration, seekTo, showControls]);

  const skipBackward = React.useCallback(() => {
    const newTime = Math.max(positionRef.current - 10, 0);
    seekTo(newTime);
    showControls();
  }, [seekTo, showControls]);

  // Animazione skip
  const animateSkip = React.useCallback((direction: 'left' | 'right') => {
    const animation = direction === 'left' ? skipAnimationLeft : skipAnimationRight;
    
    Animated.sequence([
      Animated.timing(animation, {
        toValue: 1,
        duration: 200,
        useNativeDriver: true,
      }),
      Animated.timing(animation, {
        toValue: 0,
        duration: 300,
        useNativeDriver: true,
      }),
    ]).start();
  }, [skipAnimationLeft, skipAnimationRight]);

  // Double tap handler
  const handleVideoPress = React.useCallback((event: any) => {
    const now = Date.now();
    const DOUBLE_PRESS_DELAY = 300;
    console.log('[player] tap', { now, lastTap: lastTap.current });

    if (singleTapTimeout.current) {
      clearTimeout(singleTapTimeout.current);
      singleTapTimeout.current = null;
    }

    if (now - lastTap.current < DOUBLE_PRESS_DELAY) {
      const { locationX } = event.nativeEvent;
      const screenWidth = Dimensions.get('window').width;
      console.log('[player] double tap', { locationX, screenWidth });

      if (locationX < screenWidth / 2) {
        skipBackward();
        animateSkip('left');
      } else {
        skipForward();
        animateSkip('right');
      }
    } else {
      singleTapTimeout.current = setTimeout(() => {
        console.log('[player] single tap -> toggle');
        toggleControls();
        singleTapTimeout.current = null;
      }, DOUBLE_PRESS_DELAY);
    }

    lastTap.current = now;
  }, [skipBackward, skipForward, animateSkip, toggleControls]);





  React.useEffect(() => {
    return () => {
      if (singleTapTimeout.current) {
        clearTimeout(singleTapTimeout.current);
      }
      if (seekingResetTimeout.current) {
        clearTimeout(seekingResetTimeout.current);
      }
    };
  }, []);


  const changeScreenOrientation = React.useCallback(async (pressed_button = false) => {
    
    if (pressed_button) {
      try {
        if (Platform.OS === 'ios') {
          Orientation.lockToPortrait();
        }
        await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
      } catch (error) {
      }
    } else if (!videoState.isLoaded) {
      try {
        if (Platform.OS === 'ios') {
          Orientation.lockToLandscape();
        }
        await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE_RIGHT);
      } catch (error) {
      }
    } else if (videoState.isLoaded) {
      // When video is loaded, allow manual rotation
      try {
        if (Platform.OS === 'ios') {
          Orientation.unlockAllOrientations();
          await ScreenOrientation.unlockAsync();
        } else {
          // On Android, don't unlock - keep it landscape to prevent portrait jumps
          await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE_RIGHT);
        }
      } catch (error) {
      }
    }
  }, [videoState.isLoaded]);

  React.useEffect(() => {
    const expoOrientationListener = ScreenOrientation.addOrientationChangeListener((event) => {
      // Use setTimeout to avoid useInsertionEffect warning
      setTimeout(() => {
        // Solo aggiorna resize mode, non forzare cambi di orientamento
        dispatch({ 
          resizeMode: event.orientationInfo.orientation <= 2 ? "contain" : "stretch" 
        });
      }, 0);
    });

    return () => {
      ScreenOrientation.removeOrientationChangeListener(expoOrientationListener);
    };
  }, []);

  // Allow only specific orientations when video is loaded, avoiding auto-rotation
  React.useEffect(() => {
    if (videoState.isLoaded) {
      const enableControlledRotation = async () => {
        try {
          if (Platform.OS === 'android') {
            // On Android, keep it locked to prevent unwanted rotation
            await ScreenOrientation.lockAsync(
              ScreenOrientation.OrientationLock.LANDSCAPE_RIGHT
            );
          } else {
            // iOS behavior
            await ScreenOrientation.lockAsync(
              ScreenOrientation.OrientationLock.LANDSCAPE
            );
          }
        } catch (error) {
        }
      };
      
      // Small delay to ensure video is properly initialized
      setTimeout(enableControlledRotation, 500);
    }
  }, [videoState.isLoaded]);

  React.useEffect(() => {
    if (videoState.id === null && videoState.videoDuration && videoState.isLoaded) {
      durationRef.current = videoState.videoDuration;
      const getStoredVideoTime = async () => {
        const storedVideoTime = await getVideoTime(target);
        if (storedVideoTime) {
          videoRef.current?.seek(storedVideoTime.percentuale > 90 ? 0 : storedVideoTime.tempo, 0);
        } else if (params.videoKey) {
          const storedPosition = await Storetime.getVideoPosition(params.videoKey);
          videoRef.current?.seek(storedPosition ? parseInt(storedPosition) : 0, 0);
        } else {
          videoRef.current?.seek(0);
        }
        // Da qui in poi l'avanzamento viene salvato sul server
        dispatch({ id: target.object_id });
      };

      getStoredVideoTime();
    }
  }, [videoState.id, videoState.videoDuration, videoState.isLoaded, target, params.videoKey]);

  const lastUpdateTime = useRef<number>(0);
  const isUserSeeking = useRef<boolean>(false);

  const debouncedUpdate = useCallback(async (position: number) => {
    const now = Date.now();
    if (now - lastUpdateTime.current < DEBOUNCE_DELAY && !isUserSeeking.current) {
      return;
    }
    lastUpdateTime.current = now;
    await updateVideoTime(position);
  }, [updateVideoTime]);

  const handleProgress = useCallback((position: number, buffer: number) => {
    positionRef.current = position;
    progressControlsRef.current?.updatePosition(position, buffer);
    if (idRef.current !== null) {
      debouncedUpdate(position);
    }
  }, [debouncedUpdate]);

  const handleSeekingChange = useCallback((seeking: boolean) => {
    isUserSeeking.current = seeking;
    dispatch({ isSeeking: seeking });
  }, []);

  React.useEffect(() => {
    idRef.current = videoState.id;
  }, [videoState.id]);

  React.useLayoutEffect(() => {
    navigation.setOptions({
      headerShown: false, // Nascondi completamente la header
    });
  }, [navigation]);

  // App State listener per resume ottimizzato
  React.useEffect(() => {
    const handleAppStateChange = (nextAppState: AppStateStatus) => {
      if (appState.current.match(/inactive|background/) && nextAppState === 'active') {
        // App tornata in foreground - resume rapido
        if (wasBackgrounded.current && videoState.isLoaded) {
          dispatch({ isPlaying: true });
          wasBackgrounded.current = false;
        }
      } else if (nextAppState.match(/inactive|background/)) {
        // App va in background
        wasBackgrounded.current = true;
        if (videoState.isPlaying) {
          dispatch({ isPlaying: false });
        }
      }
      appState.current = nextAppState;
    };

    const subscription = AppState.addEventListener('change', handleAppStateChange);
    return () => subscription?.remove();
  }, [videoState.isLoaded, videoState.isPlaying]);

  useFocusEffect(
    React.useCallback(() => {
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        navigateBack();
        return true;
      });
      return () => {
        if (subscription && subscription.remove) {
          subscription.remove();
        }
      };
    }, [navigateBack])
  );

  // Comprehensive memory cleanup
  React.useEffect(() => {
    return () => {
      // Cleanup timeouts
      if (controlsTimeout.current) {
        clearTimeout(controlsTimeout.current);
      }
      
      // Stop video and release resources
      videoRef.current?.pause();
      
      // Clear animations
      skipAnimationLeft.stopAnimation();
      skipAnimationRight.stopAnimation();
      controlsOpacity.stopAnimation();
      
      // Force orientation reset
      runAfterInteractions(() => {
        if (Platform.OS === 'ios') {
          Orientation.lockToPortrait();
        }
        void ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch((error) => {
        });
      });
    };
  }, []);


  // Formatta il titolo con info serie/episodio (evita duplicazioni se è presente il logo)
  const formattedTitle = React.useMemo(() => {
    if (logoUrl) {
      if (params.stagione && params.episodio) {
        const seasonStr = `S${parseInt(params.stagione).toString().padStart(2, '0')}`;
        const episodeStr = `E${parseInt(params.episodio).toString().padStart(2, '0')}`;
        return params.nomeEpisodio
          ? `${seasonStr}:${episodeStr} - ${params.nomeEpisodio}`
          : `${seasonStr}:${episodeStr}`;
      }
      return '';
    }

    return formatSeriesInfo(
      params.titolo,
      params.stagione ? parseInt(params.stagione) : undefined,
      params.episodio ? parseInt(params.episodio) : undefined,
      params.nomeEpisodio
    );
  }, [logoUrl, params.titolo, params.stagione, params.episodio, params.nomeEpisodio]);

  return (
    <View pointerEvents="box-none" style={styles.container}>
      <StatusBar hidden />
      {videoState.isBuffering && <Buffering />}
      
      {/* Video Player */}
      <Video
        {...getOptimizedVideoProps()}
        ref={videoRef}
        style={tw`w-full h-full absolute top-0 bottom-0 left-0 right-0`}
        source={{
          uri: encodedStreamingUrl,
          bufferConfig: {
            minBufferMs: 10000,
            maxBufferMs: 30000,
            bufferForPlaybackMs: 1500,
            bufferForPlaybackAfterRebufferMs: 3000,
          }
        }}
        resizeMode={videoState.resizeMode}
        onBuffer={(e: { isBuffering: boolean; bufferValue?: number }) => dispatch({ 
          isBuffering: e.isBuffering,
          bufferPercentage: Platform.OS === 'ios' ? (e.bufferValue || 0) * 100 : 
                           Platform.OS === 'android' ? (e.bufferValue || 0) * 100 : 0
        })}
        onError={(error) => {
          console.error('[VideoStreaming] onError:', JSON.stringify(error, null, 2));
          console.error('[VideoStreaming] encodedStreamingUrl:', encodedStreamingUrl);
          console.error('[VideoStreaming] Platform:', Platform.OS);
        }}
        controls={false}
        // Performance optimizations
        poster={params.backgroundPoster}
        posterResizeMode="cover"
        allowsExternalPlayback={true}
        playWhenInactive={true}
        playInBackground={false}
        ignoreSilentSwitch="ignore"
        progressUpdateInterval={1000} // Update every second instead of default
        showNotificationControls={false}
        onLoadStart={() => {
          console.log('[VideoStreaming] onLoadStart - rawURL:', params.streamingURL, '| Platform:', Platform.OS);
          changeScreenOrientation();
          dispatch({ isLoaded: false });
        }}
        fullscreenAutorotate={false}
        fullscreen={false}
        onExternalPlaybackChange={(e: any) => {
          setIsAirPlayActive(Boolean(e?.isExternalPlaybackActive));
        }}
        onProgress={(e) => {
          handleProgress(e.currentTime, e.playableDuration || e.currentTime);
        }}
        paused={!videoState.isPlaying}
        onSeek={(e) => {
          isUserSeeking.current = true;
          positionRef.current = e.currentTime;
          progressControlsRef.current?.updatePosition(e.currentTime);
          dispatch({ isSeeking: false });
          if (videoState.id !== null) {
            updateVideoTime(e.currentTime);
          }
          setTimeout(() => {
            isUserSeeking.current = false;
          }, 1000);
        }}
        onLoad={async (e) => {
          console.log('[VideoStreaming] onLoad - duration:', e.duration, '| Platform:', Platform.OS);
          dispatch({
            isLoaded: true,
            firstPlay: false,
            videoDuration: e.duration,
            isPlaying: true,
            isBuffering: false
          });
          showControls();
          await delay(2000);
          // Keep controlled orientation instead of full unlock
        }}
        onEnd={navigateBack}
      />

      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={handleVideoPress} // mantiene single/double tap e skip
      />

      {/* Indicatore AirPlay attivo */}
      {isAirPlayActive && (
        <View style={tw`absolute top-16 self-center bg-black/85 px-4 py-2 rounded-full flex-row items-center border border-cyan-400 z-20`}>
          <MaterialIcons name="airplay" size={18} color="#00D4FF" />
          <Text style={tw`text-white text-xs font-semibold ml-2`}>In riproduzione via AirPlay</Text>
        </View>
      )}

      {/* Controlli Custom Netflix-Style */}
      {videoState.controlsVisible && (
        <Animated.View
          pointerEvents="box-none"
          style={[styles.controlsContainer, { opacity: controlsOpacity }]}
        >
          {/* Header Controls */}
          <View style={styles.topControls}>
            {/* Left side: Back button + Logo */}
            <View style={styles.leftControls}>
              <TouchableOpacity 
                onPress={navigateBack}
                style={styles.backButton}
              >
                <Ionicons name="arrow-back" size={26} color="white" />
              </TouchableOpacity>
              
              {/* Logo del media (se disponibile) */}
              {logoUrl && (
                <Image
                  source={{ uri: logoUrl }}
                  style={styles.mediaLogo}
                  {...getOptimizedImageProps()}
                />
              )}
            </View>
            
            {/* Center: Title (spazio proporzionato e flessibile tra sinistra e destra) */}
            {Boolean(formattedTitle) && (
              <View style={styles.centerTitleContainer}>
                <Text style={styles.titleText} numberOfLines={2} ellipsizeMode="tail">
                  {formattedTitle}
                </Text>
              </View>
            )}
            
            {/* Right side: AirPlay & Fullscreen button */}
            <View style={styles.rightControls}>
              {Platform.OS === 'ios' && (
                <AirPlayButton
                  isActive={isAirPlayActive}
                  size={24}
                  style={styles.fullscreenButton}
                />
              )}
              <TouchableOpacity 
                onPress={toggleFullscreen}
                style={styles.fullscreenButton}
              >
                <MaterialIcons 
                  name={videoState.isFullscreen ? "fullscreen-exit" : "fullscreen"} 
                  size={26} 
                  color="white" 
                />
              </TouchableOpacity>
            </View>
          </View>

          {/* Center Controls */}
          <View style={styles.centerControls}>
            <TouchableOpacity 
              onPress={skipBackward}
              style={styles.skipButton}
            >
              <Ionicons name="play-skip-back" size={32} color="white" />
              <Text style={styles.skipText}>10</Text>
            </TouchableOpacity>

            <TouchableOpacity 
              onPress={togglePlayPause}
              style={styles.playButton}
            >
              <Ionicons 
                name={videoState.isPlaying ? "pause" : "play"} 
                size={48} 
                color="white" 
              />
            </TouchableOpacity>

            <TouchableOpacity 
              onPress={skipForward}
              style={styles.skipButton}
            >
              <Ionicons name="play-skip-forward" size={32} color="white" />
              <Text style={styles.skipText}>10</Text>
            </TouchableOpacity>
          </View>

          {/* Bottom Controls */}
          <View style={styles.bottomControls}>
            <ProgressControls
              ref={progressControlsRef}
              videoDuration={videoState.videoDuration}
              isLoaded={videoState.isLoaded}
              isAndroid={isAndroid}
              controlsOpacity={controlsOpacity}
              positionRef={positionRef}
              onSeek={seekTo}
              onSeekingChange={handleSeekingChange}
            />
          </View>
        </Animated.View>
      )}

      {/* Skip Animations */}
      <Animated.View 
        style={[
          styles.skipIndicatorLeft,
          {
            opacity: skipAnimationLeft,
            transform: [{
              scale: skipAnimationLeft.interpolate({
                inputRange: [0, 1],
                outputRange: [0.8, 1.2],
              })
            }]
          }
        ]}
        pointerEvents="none"
      >
        <View style={styles.skipContent}>
          <Ionicons name="play-skip-back" size={40} color="white" />
          <Text style={styles.skipIndicatorText}>-10s</Text>
        </View>
      </Animated.View>

      <Animated.View 
        style={[
          styles.skipIndicatorRight,
          {
            opacity: skipAnimationRight,
            transform: [{
              scale: skipAnimationRight.interpolate({
                inputRange: [0, 1],
                outputRange: [0.8, 1.2],
              })
            }]
          }
        ]}
        pointerEvents="none"
      >
        <View style={styles.skipContent}>
          <Ionicons name="play-skip-forward" size={40} color="white" />
          <Text style={styles.skipIndicatorText}>+10s</Text>
        </View>
      </Animated.View>
    </View>
  );
}

// Utility per formattare tempo
function formatTime(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);

  if (hrs > 0) {
    return `${hrs}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

type ProgressControlsHandle = {
  updatePosition: (position: number, buffer?: number) => void;
};

type ProgressControlsProps = {
  videoDuration: number;
  isLoaded: boolean;
  isAndroid: boolean;
  controlsOpacity: Animated.Value;
  positionRef: React.MutableRefObject<number>;
  onSeek: (seconds: number) => void;
  onSeekingChange: (seeking: boolean) => void;
};

// Isola la UI di avanzamento: aggiorna solo questo sottoalbero durante la riproduzione
const ProgressControls = React.forwardRef<ProgressControlsHandle, ProgressControlsProps>(
  function ProgressControls({ videoDuration, isLoaded, isAndroid, controlsOpacity, positionRef, onSeek, onSeekingChange }, ref) {
    const [position, setPosition] = React.useState(positionRef.current);
    const [bufferPosition, setBufferPosition] = React.useState(positionRef.current);
    const [progressWidth, setProgressWidth] = React.useState(0);
    const seekingResetTimeout = React.useRef<ReturnType<typeof setTimeout> | null>(null);

    React.useImperativeHandle(ref, () => ({
      updatePosition: (nextPosition: number, nextBuffer?: number) => {
        setPosition(nextPosition);
        if (nextBuffer !== undefined) {
          setBufferPosition(nextBuffer);
        }
      },
    }), []);

    React.useEffect(() => {
      return () => {
        if (seekingResetTimeout.current) {
          clearTimeout(seekingResetTimeout.current);
        }
      };
    }, []);

    const handleProgressLayout = React.useCallback((event: LayoutChangeEvent) => {
      if (!isAndroid) return;
      const { width } = event.nativeEvent.layout;
      setProgressWidth((prev) => (width !== prev ? width : prev));
    }, [isAndroid]);

    const androidThumbLeft = React.useMemo(() => {
      if (!isAndroid || progressWidth <= 0 || videoDuration <= 0) {
        return 0;
      }
      const ratio = Math.min(Math.max(position / videoDuration, 0), 1);
      const minCenter = ANDROID_THUMB_SIZE / 2;
      const maxCenter = Math.max(progressWidth - ANDROID_THUMB_SIZE / 2, minCenter);
      const center = Math.min(Math.max(progressWidth * ratio, minCenter), maxCenter);
      return center - ANDROID_THUMB_SIZE / 2;
    }, [isAndroid, progressWidth, position, videoDuration]);

    const androidThumbOpacity = React.useMemo(() => {
      if (!isAndroid) return null;
      return controlsOpacity.interpolate({
        inputRange: [0, 0.2, 1],
        outputRange: [0, 0.4, 1],
        extrapolate: 'clamp',
      });
    }, [isAndroid, controlsOpacity]);

    const clampedProgressRatio = videoDuration > 0
      ? Math.min(Math.max(position / videoDuration, 0), 1)
      : 0;
    const clampedBufferRatio = videoDuration > 0
      ? Math.min(Math.max(bufferPosition / videoDuration, 0), 1)
      : 0;
    const progressWidthPx = Math.max(0, progressWidth * clampedProgressRatio);
    const bufferWidthPx = Math.max(progressWidthPx, Math.min(progressWidth, progressWidth * clampedBufferRatio));
    const bufferPercentage = clampedBufferRatio * 100;

    return (
      <View style={styles.progressContainer}>
        <Text style={styles.timeText}>
          {formatTime(position)}
        </Text>

        {/* Netflix-style Progress Bar */}
        <Animated.View
          style={[styles.netflixProgressContainer, isAndroid && styles.androidProgressContainer]}
          onLayout={handleProgressLayout}
        >
          {isAndroid && progressWidth > 0 && videoDuration > 0 && (
            <View pointerEvents="none" style={styles.androidTrackWrapper}>
              <View
                style={[
                  styles.androidTrackBuffer,
                  { width: bufferWidthPx }
                ]}
              />
              <View
                style={[
                  styles.androidTrackProgress,
                  { width: progressWidthPx }
                ]}
              />
            </View>
          )}

          {!isAndroid && isLoaded && videoDuration > 0 && (
            <View style={styles.bufferBar}>
              <View
                style={[
                  styles.bufferFill,
                  {
                    width: (bufferPercentage + '%') as DimensionValue
                  }
                ]}
              />
            </View>
          )}

          <Slider
            style={[styles.netflixSlider, isAndroid && styles.androidSliderTouchable]}
            minimumValue={0}
            maximumValue={videoDuration}
            value={position}
            onValueChange={(value) => {
              onSeekingChange(true);
              setPosition(value);
              if (seekingResetTimeout.current) {
                clearTimeout(seekingResetTimeout.current);
              }
              seekingResetTimeout.current = setTimeout(() => {
                onSeekingChange(false);
                seekingResetTimeout.current = null;
              }, 350);
            }}
            onSlidingComplete={(value) => {
              if (seekingResetTimeout.current) {
                clearTimeout(seekingResetTimeout.current);
                seekingResetTimeout.current = null;
              }
              onSeekingChange(false);
              onSeek(value);
            }}
            minimumTrackTintColor={isAndroid ? 'transparent' : '#E50914'}
            maximumTrackTintColor={isAndroid ? 'transparent' : 'rgba(255,255,255,0.35)'}
            thumbTintColor={isAndroid ? 'transparent' : '#E50914'}
            tapToSeek={isAndroid}
          />

          {isAndroid && progressWidth > 0 && videoDuration > 0 && (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.androidCustomThumb,
                { left: androidThumbLeft },
                androidThumbOpacity ? { opacity: androidThumbOpacity } : null
              ]}
            />
          )}
        </Animated.View>

        <Text style={styles.timeText}>
          {formatTime(videoDuration)}
        </Text>
      </View>
    );
  }
);

const ANDROID_THUMB_SIZE = 24;

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: "center",
    backgroundColor: "black",
    position: "relative",
    // Prevent white flash during orientation changes
    opacity: 1,
  },
  controlsContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'space-between',
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  topControls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 20,
    paddingBottom: 15,
  },
  leftControls: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    zIndex: 2,
  },
  centerTitleContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    zIndex: 1,
  },
  backButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleText: {
    color: 'white',
    fontSize: 15,
    fontWeight: 'bold',
    textAlign: 'center',
  },
  fullscreenButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerControls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flex: 1,
    gap: 40,
  },
  playButton: {
    padding: 16,
    borderRadius: 40,
    backgroundColor: 'rgba(0,0,0,0.7)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipButton: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  skipText: {
    position: 'absolute',
    color: 'white',
    fontSize: 12,
    fontWeight: 'bold',
    textAlign: 'center',
    width: 20,
  },
  bottomControls: {
    paddingHorizontal: 20,
    paddingBottom: 40,
  },
  progressContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 15,
  },
  // Netflix-style Progress Bar
  netflixProgressContainer: {
    flex: 1,
    height: 40,
    justifyContent: 'center',
    position: 'relative',
  },
  bufferBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 4,
    backgroundColor: 'rgba(255,255,255,0.3)', // Background grigio scuro
    borderRadius: 2,
    zIndex: 1,
  },
  bufferFill: {
    height: '100%',
    backgroundColor: 'rgba(255,255,255,0.6)', // Buffer grigio chiaro
    borderRadius: 2,
  },
  netflixSlider: {
    flex: 1,
    height: 40,
    zIndex: 2,
  },
  androidProgressContainer: {
    height: 52,
    paddingVertical: 8,
    justifyContent: 'center',
  },
  androidTrackWrapper: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: '50%',
    marginTop: -3,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.18)',
    overflow: 'hidden',
    zIndex: 1,
  },
  androidTrackBuffer: {
    position: 'absolute',
    left: 0,
    top: 0,
    height: '100%',
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.35)',
  },
  androidTrackProgress: {
    position: 'absolute',
    left: 0,
    top: 0,
    height: '100%',
    borderRadius: 3,
    backgroundColor: '#E50914',
  },
  androidSliderTouchable: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    opacity: 0,
    zIndex: 2,
  },
  androidCustomThumb: {
    position: 'absolute',
    top: '50%',
    width: ANDROID_THUMB_SIZE,
    height: ANDROID_THUMB_SIZE,
    marginTop: -ANDROID_THUMB_SIZE / 2,
    borderRadius: ANDROID_THUMB_SIZE / 2,
    backgroundColor: '#E50914',
    borderWidth: 3,
    borderColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOpacity: 0.4,
    shadowOffset: { width: 0, height: 3 },
    shadowRadius: 6,
    elevation: 6,
    zIndex: 3,
  },
  timeText: {
    color: 'white',
    fontSize: 14,
    fontWeight: '500',
    minWidth: 45,
    textAlign: 'center',
  },
  netflixThumb: {
    width: 16,
    height: 16,
    backgroundColor: '#E50914',
  },
  netflixTrack: {
    height: 4,
    borderRadius: 2,
  },
  // Legacy styles (da rimuovere eventualmente)
  progressSlider: {
    flex: 1,
    height: 40,
  },
  sliderThumb: {
    width: 16,
    height: 16,
    backgroundColor: '#E50914',
  },
  sliderTrack: {
    height: 4,
    borderRadius: 2,
  },
  skipIndicatorLeft: {
    position: 'absolute',
    left: 50,
    top: '50%',
    transform: [{ translateY: -50 }],
    backgroundColor: 'rgba(0,0,0,0.8)',
    borderRadius: 50,
    padding: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipIndicatorRight: {
    position: 'absolute',
    right: 50,
    top: '50%',
    transform: [{ translateY: -50 }],
    backgroundColor: 'rgba(0,0,0,0.8)',
    borderRadius: 50,
    padding: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipContent: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipIndicatorText: {
    color: 'white',
    fontSize: 14,
    fontWeight: 'bold',
    marginTop: 5,
  },
  rightControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flexShrink: 0,
    zIndex: 2,
  },
  mediaLogo: {
    width: 110,
    height: 44,
    marginLeft: 14,
    resizeMode: 'contain',
  },
  debugLogo: {
    width: 80,
    height: 45,
    backgroundColor: 'rgba(255,0,0,0.3)',
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 4,
  },
});



