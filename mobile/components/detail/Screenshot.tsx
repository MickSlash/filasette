import { Image } from "expo-image";
import { Pressable } from "react-native";
import tw from "twrnc";
import { Skeleton } from "../animations";
import { memo, useState } from "react";
import { transformImageUrl } from "../../utils/imageUtils";

type Props = {
  immagine_url: string;
  onPress?: () => void;
};

const Screenshot = ({ immagine_url, onPress }: Props) => {
  const [isLoading, setIsLoading] = useState(true);

  return (
    <Pressable onPress={onPress} style={tw`w-72 h-40 relative`}>
      {/* Skeleton sempre sotto */}
      {isLoading && (
        <Skeleton
          colorMode="dark"
          backgroundColor="#D4D4D4"
          width={288}
          height={160}
          radius="square"
          style={{ position: 'absolute', top: 0, left: 0, zIndex: 1 }}
        />
      )}
      
      {/* Immagine sempre presente */}
      <Image
        source={{ uri: transformImageUrl(immagine_url) }}
        contentFit="cover"
        style={[tw`w-72 h-40 rounded-xl`, { 
          position: 'absolute', 
          top: 0, 
          left: 0, 
          zIndex: 2,
          opacity: isLoading ? 0 : 1 
        }]}
        onLoad={() => setIsLoading(false)}
        onError={() => setIsLoading(false)}
      />
    </Pressable>
  );
};

export default memo(Screenshot);
