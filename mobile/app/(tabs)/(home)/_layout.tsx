import { Stack } from 'expo-router';
import Toast from 'react-native-toast-message';


const Layout = () => {
  return (
    <>
    <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name='index' />
        <Stack.Screen name='[routeData]' />
    </Stack>
    <Toast />
    </>
  )
}

export default Layout