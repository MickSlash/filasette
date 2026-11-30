import React, { useContext, useEffect, useState, useCallback } from "react";
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { StatusBar } from "expo-status-bar";
import { LinearGradient } from "expo-linear-gradient";
import * as ImagePicker from "expo-image-picker";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import Ionicons from "@expo/vector-icons/Ionicons";
import Toast from "react-native-toast-message";
import tw from "twrnc";

import AuthContext from "../../../auth/context";
import useUpdateProfileMutation from "../../../hooks/updateProfileImages";
import { hapticLight, hapticSuccess } from "../../../utils/haptics";

const ChangeAvatarScreen = () => {
  const { user, setUser } = useContext(AuthContext);
  const [pickedImage, setPickedImage] = useState<string | null>(null);
  const { updateProfile, isSuccess, isPending, error, reset } = useUpdateProfileMutation();

  const currentSavedImage = user?.immagine_profilo || "";
  const displayedImage = pickedImage || currentSavedImage;
  const themeColor = user?.colore_tema || "#00D4FF";

  // Quando la mutazione ha successo, aggiorniamo il profilo globale e azzeriamo la bozza
  useEffect(() => {
    if (isSuccess && pickedImage) {
      hapticSuccess();
      if (user) {
        setUser({ ...user, immagine_profilo: pickedImage });
      }
      setPickedImage(null);
      if (reset) {
        reset();
      }
    }
  }, [isSuccess, pickedImage, user, setUser, reset]);

  // Seleziona immagine dalla galleria
  const pickFromLibrary = useCallback(async () => {
    hapticLight();
    try {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== "granted") {
        Alert.alert(
          "Permesso Richiesto",
          "È necessario autorizzare l'accesso alla galleria per scegliere un nuovo avatar.",
          [{ text: "OK" }]
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.88,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        hapticLight();
        setPickedImage(result.assets[0].uri);
      }
    } catch (err) {
      console.error("Errore selezione foto:", err);
      Toast.show({
        type: "error",
        text1: "Errore",
        text2: "Impossibile aprire la galleria.",
      });
    }
  }, []);

  // Scatta una foto tramite fotocamera
  const takePhoto = useCallback(async () => {
    hapticLight();
    try {
      const { status } = await ImagePicker.requestCameraPermissionsAsync();
      if (status !== "granted") {
        Alert.alert(
          "Permesso Richiesto",
          "È necessario autorizzare l'accesso alla fotocamera per scattare una nuova foto.",
          [{ text: "OK" }]
        );
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.88,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        hapticLight();
        setPickedImage(result.assets[0].uri);
      }
    } catch (err) {
      console.error("Errore scatto fotocamera:", err);
      Toast.show({
        type: "error",
        text1: "Errore",
        text2: "Impossibile aprire la fotocamera.",
      });
    }
  }, []);

  // Ripristina l'anteprima tornando all'avatar salvato
  const revertImage = useCallback(() => {
    hapticLight();
    setPickedImage(null);
  }, []);

  // Salva il nuovo avatar sul backend
  const handleSave = useCallback(() => {
    if (!pickedImage || isPending) return;
    hapticLight();
    updateProfile({ immagine_profilo: pickedImage });
  }, [pickedImage, isPending, updateProfile]);

  return (
    <SafeAreaView style={tw`flex-1 bg-black`} edges={["bottom", "left", "right"]}>
      <StatusBar style="light" />

      <ScrollView
        contentContainerStyle={tw`items-center px-5 pt-3 pb-10`}
        showsVerticalScrollIndicator={false}
      >
        {/* Halo / Bagliore Ambientale Superiore */}
        <View style={tw`w-full items-center relative my-4`}>
          <View
            style={[
              tw`absolute w-64 h-64 rounded-full opacity-20`,
              { backgroundColor: themeColor, top: -20 },
            ]}
          />

          {/* Hero Avatar con Ring e Pulsante Camera integrato */}
          <TouchableOpacity
            activeOpacity={0.9}
            onPress={pickFromLibrary}
            style={[
              tw`w-52 h-52 rounded-full items-center justify-center p-1 bg-neutral-900 relative`,
              {
                borderWidth: 3.5,
                borderColor: pickedImage ? "#F59E0B" : themeColor,
                shadowColor: pickedImage ? "#F59E0B" : themeColor,
                shadowOffset: { width: 0, height: 6 },
                shadowOpacity: 0.45,
                shadowRadius: 18,
                elevation: 12,
              },
            ]}
          >
            {Boolean(displayedImage) ? (
              <Image
                source={{ uri: displayedImage }}
                contentFit="cover"
                transition={200}
                style={tw`w-full h-full rounded-full`}
              />
            ) : (
              <View style={tw`w-full h-full rounded-full bg-neutral-800 items-center justify-center`}>
                <MaterialCommunityIcons name="account" size={80} color="#9CA3AF" />
              </View>
            )}

            {/* Badge Fotocamera Sovrimpresso */}
            <View
              style={tw`absolute bottom-1 right-1 bg-neutral-900 border-2 border-neutral-700 w-12 h-12 rounded-full items-center justify-center shadow-lg`}
            >
              <MaterialCommunityIcons
                name={pickedImage ? "image-edit-outline" : "camera"}
                size={22}
                color={pickedImage ? "#F59E0B" : themeColor}
              />
            </View>
          </TouchableOpacity>

          {/* Badge di Stato Anteprima */}
          <View style={tw`mt-4 flex-row items-center justify-center`}>
            {pickedImage ? (
              <View
                style={tw`flex-row items-center bg-amber-500/15 border border-amber-500/40 px-3.5 py-1.5 rounded-full`}
              >
                <View style={tw`w-2 h-2 rounded-full bg-amber-400 mr-2`} />
                <Text style={tw`text-amber-400 text-xs font-semibold tracking-wide`}>
                  Nuova anteprima (non salvata)
                </Text>
              </View>
            ) : (
              <View
                style={tw`flex-row items-center bg-emerald-500/15 border border-emerald-500/30 px-3 py-1 rounded-full`}
              >
                <View style={tw`w-2 h-2 rounded-full bg-emerald-400 mr-2`} />
                <Text style={tw`text-emerald-400 text-xs font-medium`}>
                  Avatar attuale attivo
                </Text>
              </View>
            )}
          </View>

          {/* Dettagli Profilo */}
          <Text
            style={[
              tw`text-white text-2xl tracking-wider text-center mt-3`,
              { fontFamily: "Oswald_700Bold" },
            ]}
          >
            {user?.user || "UTENTE"}
          </Text>
          <Text style={tw`text-neutral-400 text-xs text-center mt-0.5 px-4`}>
            {user?.email || "Tocca la foto o usa le opzioni sottostanti per personalizzare il tuo avatar."}
          </Text>
        </View>

        {/* Sezione Opzioni di Selezione */}
        <View style={tw`w-full mt-4`}>
          <Text
            style={tw`text-neutral-400 text-xs font-bold uppercase tracking-widest mb-3 px-1`}
          >
            Opzioni Foto
          </Text>

          {/* Opzione 1: Galleria */}
          <TouchableOpacity
            activeOpacity={0.75}
            onPress={pickFromLibrary}
            style={tw`w-full bg-neutral-900/90 border border-neutral-800 rounded-2xl p-4 flex-row items-center justify-between mb-3 shadow-sm`}
          >
            <View style={tw`flex-row items-center flex-1 pr-2`}>
              <View style={tw`w-11 h-11 rounded-xl bg-cyan-950/60 border border-cyan-800/40 items-center justify-center mr-3.5`}>
                <MaterialCommunityIcons name="image-multiple-outline" size={22} color="#00D4FF" />
              </View>
              <View style={tw`flex-1`}>
                <Text style={tw`text-white text-base font-semibold`}>
                  Scegli dalla Galleria
                </Text>
                <Text style={tw`text-neutral-400 text-xs mt-0.5`}>
                  Seleziona una foto dalla libreria del tuo dispositivo
                </Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={18} color="#6B7280" />
          </TouchableOpacity>

          {/* Opzione 2: Fotocamera */}
          <TouchableOpacity
            activeOpacity={0.75}
            onPress={takePhoto}
            style={tw`w-full bg-neutral-900/90 border border-neutral-800 rounded-2xl p-4 flex-row items-center justify-between mb-3 shadow-sm`}
          >
            <View style={tw`flex-row items-center flex-1 pr-2`}>
              <View style={tw`w-11 h-11 rounded-xl bg-emerald-950/60 border border-emerald-800/40 items-center justify-center mr-3.5`}>
                <MaterialCommunityIcons name="camera-outline" size={22} color="#10B981" />
              </View>
              <View style={tw`flex-1`}>
                <Text style={tw`text-white text-base font-semibold`}>
                  Scatta una Nuova Foto
                </Text>
                <Text style={tw`text-neutral-400 text-xs mt-0.5`}>
                  Usa la fotocamera per un ritratto istantaneo
                </Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={18} color="#6B7280" />
          </TouchableOpacity>

          {/* Opzione 3: Ripristina (visibile solo se modificato) */}
          {Boolean(pickedImage) && (
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={revertImage}
              style={tw`w-full bg-neutral-900/50 border border-neutral-800/80 rounded-2xl p-3.5 flex-row items-center justify-center gap-2 mb-3`}
            >
              <MaterialCommunityIcons name="undo-variant" size={18} color="#EF4444" />
              <Text style={tw`text-red-400 text-sm font-semibold`}>
                Annulla e ripristina immagine salvata
              </Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Pulsante Principale: Salva Modifiche */}
        <View style={tw`w-full mt-4`}>
          {pickedImage ? (
            <TouchableOpacity
              activeOpacity={0.85}
              disabled={isPending}
              onPress={handleSave}
              style={tw`w-full rounded-2xl overflow-hidden shadow-lg`}
            >
              <LinearGradient
                colors={["#2563EB", "#0284C7"]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={tw`py-4 px-5 flex-row items-center justify-center`}
              >
                {isPending ? (
                  <View style={tw`flex-row items-center gap-2.5`}>
                    <ActivityIndicator size="small" color="#FFFFFF" />
                    <Text
                      style={[
                        tw`text-white text-base tracking-wider font-bold`,
                        { fontFamily: "Oswald_700Bold" },
                      ]}
                    >
                      SALVATAGGIO IN CORSO...
                    </Text>
                  </View>
                ) : (
                  <View style={tw`flex-row items-center gap-2`}>
                    <MaterialCommunityIcons name="check-circle-outline" size={20} color="#FFFFFF" />
                    <Text
                      style={[
                        tw`text-white text-base tracking-wider font-bold`,
                        { fontFamily: "Oswald_700Bold" },
                      ]}
                    >
                      SALVA NUOVO AVATAR
                    </Text>
                  </View>
                )}
              </LinearGradient>
            </TouchableOpacity>
          ) : (
            <View
              style={tw`w-full bg-neutral-900/60 border border-neutral-800/80 rounded-2xl py-4 px-5 items-center justify-center`}
            >
              <Text style={tw`text-neutral-500 text-sm font-semibold tracking-wide uppercase`}>
                Nessuna modifica da salvare
              </Text>
            </View>
          )}
        </View>

        {/* Card Suggerimenti e Linee Guida */}
        <View
          style={tw`w-full bg-neutral-900/40 border border-neutral-800/60 rounded-2xl p-4 mt-6 flex-row items-start gap-3`}
        >
          <MaterialCommunityIcons
            name="information-outline"
            size={22}
            color="#00D4FF"
            style={tw`mt-0.5`}
          />
          <View style={tw`flex-1`}>
            <Text style={tw`text-white text-sm font-semibold mb-1`}>
              Suggerimenti per l'avatar
            </Text>
            <Text style={tw`text-neutral-400 text-xs leading-4`}>
              • Per la migliore resa, inquadra il volto o il soggetto al centro.{"\n"}
              • Sono supportati i formati standard JPG, PNG e WEBP.{"\n"}
              • Il tuo nuovo avatar sarà visibile nelle chat private, nei commenti e nel tuo profilo pubblico.
            </Text>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

export default ChangeAvatarScreen;