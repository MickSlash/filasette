import React from 'react';
import { Text, TouchableOpacity, ActivityIndicator } from 'react-native';
import tw from '../../lib/tailwind';

type ButtonFormProps = {
  title: string;
  handlePress: () => void;
  containerStyle?: string;
  textStyles?: string;
  isLoading?: boolean;
  disabled?: boolean;
}

const ButtonForm = ({
    title,
    handlePress,
    containerStyle,
    isLoading,
    textStyles,
    ...props
}: ButtonFormProps) => {
    return (
        <TouchableOpacity
            {...props}
            onPress={handlePress}
            activeOpacity={0.8}
            style={tw `bg-secondary rounded-xl min-h-[62px] justify-center items-center ${containerStyle ?? ""} ${isLoading? "opacity-50" : ""}`}
        >
            {isLoading ? (
                <ActivityIndicator color="black" />
            ) : (
                <Text style={tw `text-primary font-semibold text-lg ${textStyles ?? ""}`}>
                    {title}
                </Text>
            )}
        </TouchableOpacity>
    );
};

export default ButtonForm;
