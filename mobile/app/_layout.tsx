import "../utils/backHandlerPolyfill";
import { Stack } from "expo-router"
import { useState, useEffect, useCallback, useMemo } from "react";
import { queryClient, asyncStoragePersister } from "../queryClient";
import { useReactQueryDevTools } from "@dev-plugins/react-query";
import AuthStorage from "../auth/AuthStorage";
import { getUserbyToken } from "../hooks/getUserbyToken";
import { setCachedAuthToken } from "../services/api-client";
import Toast from "react-native-toast-message";
import { User } from "../types/types";
import AuthContext from "../auth/context";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import NetInfo from '@react-native-community/netinfo'
import { onlineManager } from '@tanstack/react-query'
import { useFonts } from 'expo-font';
import {
  Inter_300Light,
  Inter_400Regular,
  Inter_700Bold,
  Inter_800ExtraBold,
} from '@expo-google-fonts/inter';
import {
  Oswald_700Bold,
} from '@expo-google-fonts/oswald';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import SplashScreen from "../components/login/SplashScreen";
import { KeyboardProvider } from "react-native-keyboard-controller";

onlineManager.setEventListener(setOnline => {
  return NetInfo.addEventListener(state => {
    setOnline(!!state.isConnected)
  })
})


const RootLayout = () => {
    const [fontsLoaded, fontsError] = useFonts({
      Inter_300Light,
      Inter_400Regular,
      Inter_700Bold,
      Inter_800ExtraBold,
      Oswald_700Bold,
    })
    const [user, setUser] = useState<User | null>(null);
    const [appIsReady, setAppIsReady] = useState(false);

    // Memoizzato: evita il re-render di ogni consumer (12+) a ogni render del root
    const authValue = useMemo(() => ({ user, setUser }), [user, setUser]);
  
    // React Query DevTools
    useReactQueryDevTools(queryClient);
  
    // Keep the splash screen visible while we fetch resources
    // SplashScreen.preventAutoHideAsync();
  
    const restoreToken = async () => {
      const token = await AuthStorage.getToken();
      if (!token) return;
      // Il client API usa subito il token (preferiti e avanzamento sono per utente)
      setCachedAuthToken(token);
      setUser((await getUserbyToken(token)).data);
    };
  
    useEffect(() => {
      async function prepare() {
        try {
          await restoreToken();
        } catch (e) {
          console.warn(e);
        } finally {
          console.log("APP IS READY");
          setAppIsReady(true);
        }
      }
  
      prepare();
    }, []);

    const onLayoutRootView = useCallback(async () => {
        if (fontsLoaded && appIsReady) {
          // await SplashScreen.hideAsync();
        }
      }, [appIsReady, fontsLoaded]);

    useEffect(() => {
        if (appIsReady) {
          onLayoutRootView();
        }
      }, [appIsReady, onLayoutRootView]);
  
    if (!appIsReady || !fontsLoaded || fontsError) {
      return <SplashScreen />
    }


  return (
    <KeyboardProvider>
    <AuthContext.Provider value={authValue}>
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={{
        persister: asyncStoragePersister,
        maxAge: 1000 * 60 * 60 * 24 * 7,
        dehydrateOptions: {
          shouldDehydrateQuery: (query) => {
            return (
              query.state.status === 'success' &&
              !query.queryKey.includes('liveSearch') &&
              // Stato Premium sempre letto dall'API, mai da una copia salvata
              query.queryKey[0] !== 'premium'
            );
          },
        },
      }}
    >
    <GestureHandlerRootView style={{ flex: 1 }} onLayout={onLayoutRootView}>
    <BottomSheetModalProvider>
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
    </Stack>
    <Toast />
    </BottomSheetModalProvider>
    </GestureHandlerRootView>
    </PersistQueryClientProvider>
  </AuthContext.Provider>
  </KeyboardProvider>
  )
}

export default RootLayout;