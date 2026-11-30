import { View } from "react-native";
import { Image } from "expo-image";

// Schermata mostrata mentre l'app legge il token e carica i font
const SplashScreen = () => {
  return (
    <View style={{ flex: 1, backgroundColor: "black", alignItems: "center", justifyContent: "center" }}>
      <Image
        source={require("../../assets/brand/filasette-logo.svg")}
        contentFit="contain"
        style={{ width: "70%", height: 120 }}
      />
    </View>
  )
}

export default SplashScreen
