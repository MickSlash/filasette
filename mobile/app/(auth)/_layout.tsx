import { Stack } from "expo-router";
import Toast from "react-native-toast-message";
import { StatusBar } from "expo-status-bar";

const AuthLayout = () => {
  return (
    <>
      <StatusBar hidden />
      <Stack>
        <Stack.Screen options={{ headerShown: false }} name="sign-in" />
      </Stack>
      <Toast />
    </>
  );
};

export default AuthLayout;
