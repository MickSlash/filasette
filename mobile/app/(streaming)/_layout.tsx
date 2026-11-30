import { Stack } from 'expo-router'

const StreamingLayout = () => {
  return (
    <Stack screenOptions={{ headerShown: false, autoHideHomeIndicator: true }}>
        <Stack.Screen name="video_streaming" />
    </Stack>
  )
}

export default StreamingLayout