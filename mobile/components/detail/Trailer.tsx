import { View, Text, ActivityIndicator, Platform } from 'react-native'
import { memo, useEffect, useRef, useState } from 'react'
import Video, { VideoRef } from 'react-native-video';
import tw from 'twrnc';
import ToastComponent from '../ToastComponent';
import { Image } from 'expo-image';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as ScreenOrientation from 'expo-screen-orientation';

interface Props {
    trailer?: string;
    backgroundPoster: string;
}

const Trailer = ({ trailer, backgroundPoster }: Props) => {
  if (
    trailer === undefined ||
    trailer === '' ||
    trailer === null ||
    trailer.includes('youtube.com')
  ) {
    return null;
  }

  const normalizedTrailer = trailer;

  const [loadVideo, setLoadVideo] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [error, setError] = useState(false);
  const videoRef = useRef<VideoRef>(null);
  const [resizeMode, setResizeMode] = useState<'contain' | 'stretch' | 'none' | 'cover' | undefined>('contain');
  const [isFullScreen, setIsFullScreen] = useState<boolean>(false);

  useEffect(() => {
    const orientationSubscription = ScreenOrientation.addOrientationChangeListener((event) => {
      if (isFullScreen) {
        if(event.orientationInfo.orientation === ScreenOrientation.Orientation.PORTRAIT_UP || 
           event.orientationInfo.orientation === ScreenOrientation.Orientation.PORTRAIT_DOWN) {
          setResizeMode('contain');
        } else {
          setResizeMode('stretch');
        }
      }
    });

    return () => {
      ScreenOrientation.removeOrientationChangeListener(orientationSubscription);
    };
  }, [isFullScreen]);

  useEffect(() => {
    const prefetch = async () => {
      const prefetchFn = (Video as unknown as { prefetch?: (uri: string) => Promise<void> }).prefetch;
      if (typeof prefetchFn !== 'function') {
        return;
      }

      try {
        await prefetchFn(normalizedTrailer);
      } catch (error) {
        // Silenziosamente ignora: se il prefetch fallisce useremo lo streaming diretto
      }
    };

    prefetch();
  }, [normalizedTrailer]);


  const handleFullscreenToggle = (isFullscreen: boolean) => {
    setIsFullScreen(isFullscreen);
    if (isFullscreen) {
      ScreenOrientation.unlockAsync();
    } else {
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
    }
  };
  

  return (
    <View style={tw`w-72 h-40 flex justify-center items-center`}>
      <View style={tw`rounded-2xl overflow-hidden`}>
        {!loadVideo && 
          <View style={tw`w-full aspect-video relative`}>
            <Image source={{ uri: backgroundPoster }} style={tw `w-full h-full opacity-50`} />
            <View style={tw`absolute inset-0 flex justify-center items-center`}>
              <View style={tw`bg-black bg-opacity-60 w-15 h-15 rounded-full flex flex-col items-center justify-center`}>
                <Ionicons onPress={() => setLoadVideo(true)} name="play" size={32} color="white" />
              </View>
            </View>
            <View style={tw`absolute bottom-2 left-2 bg-black bg-opacity-60 py-2 px-3 rounded-3xl flex justify-center items-center`}>
              <Text style={tw`text-white text-sm font-semibold tracking-tight`}>
                Trailer
              </Text>
            </View>
          </View>
        }
        {loadVideo && (
          <View style={tw`relative`}>
            {isBuffering && !error && (
              <ActivityIndicator animating={isBuffering} size="large" color="#FFF" style={tw`absolute inset-0 z-10`} />
            )}
            <Video
              ref={videoRef}
              source={{ uri: normalizedTrailer }}
              style={{ width: '100%', aspectRatio: 16 / 9 }}
              resizeMode={resizeMode}
              paused={!loadVideo}
              controls={true}
              onLoadStart={() => setIsBuffering(true)}
              onFullscreenPlayerWillPresent={() => handleFullscreenToggle(true)}
              onFullscreenPlayerWillDismiss={() => handleFullscreenToggle(false)}
              onBuffer={({ isBuffering }) => {
                if (Platform.OS === 'ios') {
                  // Su iOS, nascondi l'indicatore dopo un breve ritardo
                  if (isBuffering) {
                    setIsBuffering(true);
                    setTimeout(() => setIsBuffering(false), 1000);
                  }
                } else {
                  setIsBuffering(isBuffering);
                }
              }}
              onPlaybackStateChanged={(status) => {
                if (status.isPlaying) {
                  setIsBuffering(false);
                }
              }}
              onError={() => {
                setError(true);
                setLoadVideo(false);
              }}
              onLoad={() => setIsBuffering(false)}
            />
            {error && (
              <ToastComponent 
                title="Trailer non disponibile" 
                type="error" 
                position="bottom" 
                message="Errore nel caricare il Trailer" 
              />
            )}
          </View>
        )}
      </View>
    </View>
  );
}

export default memo(Trailer);
