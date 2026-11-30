# Filasette mobile

Expo SDK 53 / React Native 0.79 app with Expo Router and TanStack Query. It uses the same Rust API as the web app
for the catalogue, the player, the account pages and Premium. Overview, setup and credits are in the
[main README](../README.md).

## Commands

```bash
npm install
cp .env.example .env       # EXPO_PUBLIC_API_URL, e.g. http://10.0.2.2:8080/api on the Android emulator
npx expo run:android       # or run:ios; a development build is needed (custom native modules)
npx tsc --noEmit
```

Notes:

- `modules/expo-airplay/` is a small native Swift module for AirPlay on iOS.
- Premium opens the PayPal Sandbox approval page with `expo-web-browser` and returns to the app through the
  `filasette://premium/conferma` link.
- Release builds need the API over HTTPS (Android blocks plain HTTP in release builds).
- In this edition the app has been type-checked and bundled (`npx expo export --platform android`) but not yet
  run on a device.
