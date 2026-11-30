import { Stack } from 'expo-router'


const MediaLayout = () => {
  return (
    <Stack>
        <Stack.Screen options={{
          presentation: "fullScreenModal",
          headerShown: false
        }} name="search" />
    </Stack>
  )
}

export default MediaLayout