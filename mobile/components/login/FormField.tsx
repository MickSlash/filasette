import { View, Text, TextInput, TouchableOpacity } from 'react-native'
import React, { useState } from 'react'
import tw from 'twrnc'
import FontAwesome6 from '@expo/vector-icons/FontAwesome6';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { FormFields } from '../../types/types';

const FormField = ({
    title, value, placeholder, handleChangeText, keyboardType, otherStyle, icon, ...props
}: FormFields) => {
    const [showPassword, setShowPassword] = useState(false)
  return (
    <View style={tw `${otherStyle || ''}`}>
      <Text style={tw `text-gray-100 ml-2 mb-2 text-base font-medium`}>{title}</Text>
    <View style={tw `w-full h-16 px-4 bg-black border-4 border-gray-900 rounded-2xl focus:border-[#E7EFFF] flex-row items-center`}>
    {icon && <MaterialCommunityIcons style={tw `mr-2`} name={icon as any} size={20} color="white" />}
    <TextInput {...props} style={tw `flex-1 text-[#E7EFFF] font-semibold text-base`} value={value} placeholder={placeholder} placeholderTextColor="#7b7b8b" onChangeText={handleChangeText} secureTextEntry={keyboardType === "password" && !showPassword} />
    {keyboardType === "password" && (
        <TouchableOpacity onPress={() => setShowPassword(!showPassword)}>
        <FontAwesome6 name={showPassword ? "eye-slash" : "eye"} size={20} color="white" />
        </TouchableOpacity>
    )}
    </View>
    </View>
  )
}

export default FormField