import { memo } from "react";
import { View, Text } from "react-native";
import { Image } from "expo-image";
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

interface AvatarProps {
  image_url?: string;
  borderWidth?: number;
  borderColor?: string;
  borderStyle?: "solid" | "dotted" | "dashed" | "";
  size?: number;
  fallbackText?: string;
}

const AvatarComponent = ({
  image_url,
  borderWidth = 0,
  borderColor = '#3B82F6',
  borderStyle,
  size = 32,
  fallbackText
}: AvatarProps) => {
  const borderStyleProp =
    borderStyle !== "" ? { borderStyle: borderStyle } : {};
  
  const hasValidImage = Boolean(image_url && image_url.trim() !== '');
  
  return (
    <View
      style={{
        borderWidth: borderWidth,
        borderColor: borderColor,
        ...borderStyleProp,
        borderRadius: size / 2,
        width: size,
        height: size,
        backgroundColor: hasValidImage ? 'transparent' : '#4B5563',
        alignItems: 'center',
        justifyContent: 'center'
      }}
    >
      {hasValidImage ? (
        <Image
          source={{ uri: image_url }}
          recyclingKey={image_url}
          cachePolicy="memory-disk"
          transition={150}
          style={{ 
            width: size, 
            height: size, 
            borderRadius: size / 2,
          }}
          contentFit="cover"
        />
      ) : (
        // Fallback: show icon or initials
        fallbackText ? (
          <Text style={{
            color: '#E5E7EB',
            fontSize: size * 0.4,
            fontWeight: 'bold'
          }}>
            {fallbackText.charAt(0).toUpperCase()}
          </Text>
        ) : (
          <MaterialCommunityIcons
            name="account"
            size={size * 0.6}
            color="#9CA3AF"
          />
        )
      )}
    </View>
  );
};

export default memo(AvatarComponent);
