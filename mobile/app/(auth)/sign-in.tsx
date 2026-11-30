import {
  View,
  Text,
} from "react-native";
import React, { useEffect, useState } from "react";
import tw, { useDeviceContext } from "twrnc";
import { Image } from "expo-image";
import FormField from "../../components/login/FormField";
import { getAuthToken } from "../../hooks/getUserbyToken";
import { useAuth } from "../../auth/useAuth";
import ButtonForm from "../../components/login/ButtonForm";
import { router } from "expo-router";
import ToastComponent from "../../components/ToastComponent";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { SafeAreaView } from "react-native-safe-area-context";

const SignIn = () => {
  useDeviceContext(tw);
  const [form, setForm] = useState({ username: "", password: "" });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const { login } = useAuth();

  const handleLogin = async () => {
    try {
      setLoading(true);
      const { username, password } = form;
      const token = await getAuthToken(username, password);
      if (!token) {
        setError(true);
        return;
      }
      await login(token);
      router.replace("/(tabs)/(home)");
    } catch (err) {
      console.log(err);
      setError(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (error) {
      setTimeout(() => {
        setError(false);
      }, 3000);
    }
  }, [error]);
  return (
    <SafeAreaView style={tw`flex-1 bg-gray-950`}>
      <View style={tw`flex-1`}>
        {/* Scrollable Content */}

        <View style={tw`w-full px-4 pt-[30vh]`}>
          <Image
            source={require("../../assets/brand/filasette-logo.svg")}
            contentFit="contain"
            style={tw`w-full h-20 -mt-20`}
          />
          <KeyboardAwareScrollView
            contentContainerStyle={tw`flex-grow justify-center`}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            <Text
              style={tw`text-[#E7EFFF] font-bold mt-10 text-xl text-center`}
            >
              Accedi su Filasette
            </Text>
            <FormField
              title="Nome Utente"
              value={form.username}
              handleChangeText={(text) => setForm({ ...form, username: text })}
              otherStyle="mt-7"
              keyboardType="default"
            />
            <FormField
              title="Password"
              value={form.password}
              handleChangeText={(text) => setForm({ ...form, password: text })}
              otherStyle="mt-7"
              keyboardType="password"
            />

            <ButtonForm
              title="Login"
              isLoading={loading}
              containerStyle="w-full mt-7"
              handlePress={handleLogin}
              textStyles="uppercase"
            />

            <View style={tw`w-full flex-row mt-5 justify-center gap-2`}>
              <Text style={tw`text-gray-400 text-center flex-shrink`}>Non hai un account? Registrati dal sito web di Filasette.</Text>
            </View>
          </KeyboardAwareScrollView>
        </View>
      </View>
      {error && (
        <ToastComponent
          type="error"
          title="Errore"
          message="Credenziali non valide"
        />
      )}
    </SafeAreaView>
  );
};

export default SignIn;
