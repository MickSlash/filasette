import { Stack, useNavigation } from "expo-router";
import Entypo from "@expo/vector-icons/Entypo";

// Se l'app viene aperta da un link su una pagina dell'account (es. il ritorno da PayPal verso
// /abbonamento, vedi app/+native-intent.tsx), sotto c'è comunque "Il mio account"
export const unstable_settings = {
  initialRouteName: "my_account",
};

const AccountLayout = () => {
  const navigation = useNavigation();
  return (
    <>
    <Stack>
      <Stack.Screen options={{
        headerShown: true,
        headerBackTitle: "Home",
        headerTitle: "Il mio account",
        headerTitleAlign: "center",
        headerTintColor: "#E7EFFF",
        headerLeft: () => <Entypo onPress={() => navigation.goBack()} name="chevron-left" size={32} color="white" />,
        headerStyle: { backgroundColor: 'black' },
      }} name="my_account"/>
      
      <Stack.Screen options={{ 
        headerTitle: "Il tuo Avatar",
        headerTintColor: "#E7EFFF",
        headerStyle: { backgroundColor: 'black' },
        headerShadowVisible: false,
        headerBackTitle: "Account"
      }} name="avatar" />

      <Stack.Screen options={{ 
        headerTitle: "Abbonamento",
        headerTintColor: "#E7EFFF",
        headerStyle: { backgroundColor: 'black' },
        }}
        name="abbonamento" />

      <Stack.Screen options={{
        headerTitle: "Modifica Profilo",
        headerTintColor: "#E7EFFF",
        headerStyle: { backgroundColor: 'black' },
        }}
        name="email" />

        <Stack.Screen options={{
        headerTitle: "Cambia Password",
        headerTintColor: "#E7EFFF",
        headerStyle: { backgroundColor: 'black' },
        }}
        name="password" />

        <Stack.Screen options={{
        headerTitle: "Termini e Condizioni APP",
        headerTintColor: "#E7EFFF",
        headerStyle: { backgroundColor: 'black' },
        }}
        name="termini" />

        <Stack.Screen options={{
        headerTitle: "Note legali",
        headerTintColor: "#E7EFFF",
        headerStyle: { backgroundColor: 'black' },
        }}
        name="dmca" />
      
    </Stack>
    </>
  )
}
export default AccountLayout;