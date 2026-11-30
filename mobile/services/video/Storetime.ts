import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

const PREFIX = 'video_pos_';

const storeVideoPosition = async (key: string, time: any) => {
  try {
    await AsyncStorage.setItem(`${PREFIX}${key}`, String(time));
  } catch (error) {
    if (__DEV__) console.warn('Error saving video position to AsyncStorage:', error);
  }
};

const getVideoPosition = async (key: string) => {
  try {
    const val = await AsyncStorage.getItem(`${PREFIX}${key}`);
    if (val !== null) return val;
    // Fallback retrocompatibilità: controlla se era memorizzato nel vecchio SecureStore
    try {
      const oldVal = await SecureStore.getItemAsync(key);
      if (oldVal) {
        await AsyncStorage.setItem(`${PREFIX}${key}`, oldVal);
        await SecureStore.deleteItemAsync(key).catch(() => {});
        return oldVal;
      }
    } catch {}
    return null;
  } catch (error) {
    if (__DEV__) console.warn('Error reading video position:', error);
    return null;
  }
};

const removeVideoPosition = async (key: string) => {
  try {
    await AsyncStorage.removeItem(`${PREFIX}${key}`);
    await SecureStore.deleteItemAsync(key).catch(() => {});
  } catch (error) {
    if (__DEV__) console.warn('Error removing video position:', error);
  }
};

export default {
  storeVideoPosition,
  getVideoPosition,
  removeVideoPosition,
};
