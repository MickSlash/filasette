import { Redirect, Tabs } from "expo-router";
import { View, Text, useWindowDimensions, PixelRatio, Platform } from "react-native";
import { useAuth } from "../../auth/useAuth";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import AvatarComponent from "../../components/AvatarComponent";

interface Props {
  name: any;
  label: string;
  focused: boolean;
}

interface TabIconProps extends Props {
  width: number;
  tabHeight: number;
  iconSize: number;
  badge?: number;
}

// Componente stabile a livello di modulo: evita mount/unmount delle icone a ogni render
const TabIcon = ({ name, label, focused, width, tabHeight, iconSize, badge }: TabIconProps) => (
  <View style={{
    flexDirection: 'column',
    justifyContent: 'center',
    alignItems: 'center',
    width: width / 4,
    height: Platform.OS === 'android' ? tabHeight - 32 : 60, // Use full available height on Android
    flex: 1,
  }}>
    <View style={{ position: 'relative' }}>
      <MaterialCommunityIcons
        name={name}
        size={iconSize}
        color={focused ? "#00D4FF" : "#FFFFFF"}
      />
      {Boolean(badge && badge > 0) && (
        <View style={{
          position: 'absolute',
          top: -4,
          right: -10,
          backgroundColor: '#EF4444',
          borderRadius: 9,
          minWidth: 18,
          height: 18,
          alignItems: 'center',
          justifyContent: 'center',
          paddingHorizontal: 4,
          borderWidth: 1.5,
          borderColor: '#222222',
        }}>
          <Text style={{
            color: '#FFFFFF',
            fontSize: 10,
            fontWeight: 'bold',
          }}>
            {badge! > 99 ? '99+' : badge}
          </Text>
        </View>
      )}
    </View>
    <Text
      style={{
        color: focused ? "#00D4FF" : "#E7EFFF",
        fontSize: 11,
        textAlign: 'center',
        marginTop: 4,
        width: width / 4 - 4,
      }}
      numberOfLines={1}
      adjustsFontSizeToFit={true}
      minimumFontScale={0.8}
    >
      {label}
    </Text>
  </View>
);

const TabsStyle = () => {
  const { user } = useAuth();
  const { height, width } = useWindowDimensions();

  if (!user) {
    return <Redirect href="/(auth)/sign-in" />;
  }

  const getPixelRatio = PixelRatio.getFontScale();
  const TabHeight = Math.max(80, height * 0.1); // Increased height for better spacing
  const calculateIconSize = getPixelRatio > 1 ? 28 : 26; // Increased icon size
  const IconSize = Math.max(26, Math.min(calculateIconSize, width * 0.08)); // Ensure minimum size
  const ScreenStyle = {
    height: TabHeight,
    backgroundColor: '#222222',
    borderTopWidth: 1,
    borderTopColor: '#222B45',
    paddingTop: Platform.OS === 'ios' ? 8 : 16, // More padding on Android
    paddingBottom: Platform.OS === 'ios' ? 20 : 16, // Balance padding for Android
  };

  return (
    <Tabs
      screenOptions={{
        tabBarStyle: ScreenStyle,
        tabBarShowLabel: false,
      }}
    >
      <Tabs.Screen
        options={{
          headerTransparent: true,
          headerShown: false,
          tabBarIcon: ({ focused }) => (
            <TabIcon name="home-outline" label="Home" focused={focused} width={width} tabHeight={TabHeight} iconSize={IconSize} />
          ),
        }}
        name="(home)"
      />
      <Tabs.Screen
        options={{
          headerTransparent: true,
          headerShown: false,
          tabBarIcon: ({ focused }) => (
            <TabIcon name="theater" label="Esplora" focused={focused} width={width} tabHeight={TabHeight} iconSize={IconSize} />
          ),
        }}
        name="explore"
      />
      <Tabs.Screen
        name="favorites"
        options={{
          headerShown: false,
          tabBarIcon: ({ focused }) => (
            <TabIcon
              name="bookmark-outline"
              label="Le mie liste"
              focused={focused}
              width={width}
              tabHeight={TabHeight}
              iconSize={IconSize}
            />
          ),
        }}
      />
      <Tabs.Screen
        options={{
          tabBarShowLabel: false,
          tabBarIcon: ({ focused }) => (
            <View style={{
              justifyContent: 'center',
              alignItems: 'center',
              width: width / 4,
              height: Platform.OS === 'android' ? TabHeight - 32 : 60, // Use full available height on Android
              flex: 1,
            }}>
              <AvatarComponent
                image_url={user?.immagine_profilo}
                borderWidth={focused ? 2 : 0}
                borderColor={focused ? "#00D4FF" : ""}
                borderStyle={focused ? "solid" : ""}
                size={IconSize * 1.1}
              />
              <Text 
                style={{
                  color: focused ? "#00D4FF" : "#E7EFFF",
                  fontSize: 11,
                  textAlign: 'center',
                  marginTop: 4,
                  width: width / 4 - 4,
                }}
                numberOfLines={1}
                adjustsFontSizeToFit={true}
                minimumFontScale={0.8}
              >
                Account
              </Text>
            </View>
          ),
          headerShown: false,
        }}
        name="(account)"
      />
    </Tabs>
  );
};

export default TabsStyle;
