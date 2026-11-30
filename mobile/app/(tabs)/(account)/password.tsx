import { View, Text, ScrollView } from 'react-native'
import React, { useState } from 'react'
import useChangePassword from '../../../hooks/changePassword';
import { SafeAreaView } from 'react-native-safe-area-context';
import tw from 'twrnc';
import FormField from '../../../components/login/FormField';
import ButtonForm from '../../../components/login/ButtonForm';
import ToastComponent from '../../../components/ToastComponent';

const password = () => {
  const [form, setForm] = useState({ old_password: "", password: "", password2: "" });
  const [oldPasswordError, setOldPasswordError] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [password2Error, setPassword2Error] = useState("");
  const { mutateAsync , isPending, isError, isSuccess } = useChangePassword();

  const handleUpdate = async () => {
    if (!form.password || !form.password2 || !form.old_password) return;
    if (form.password !== form.password2) return;
    await mutateAsync({ password_attuale: form.old_password, nuova_password: form.password })
    .then(() => {
      setForm({ old_password: "", password: "", password2: "" });
    }).catch(err => {
      // Errori per campo dell'API: { password_attuale: [...], nuova_password: [...] }
      const error = err.response?.data;
      if (error?.password_attuale) {
        setOldPasswordError(error.password_attuale.join(" "));
      }
      if (error?.nuova_password) {
        setPasswordError(error.nuova_password.join(" "));
      }
      resetError();
    })
    ;
  };


const resetError = () => {
  setTimeout(() => {
    setOldPasswordError("");
    setPasswordError("");
    setPassword2Error("");
  }, 5000);
}

  return (
    <SafeAreaView style={tw`flex-1 bg-black`}>
      <ScrollView contentContainerStyle={tw`pt-10`}>
        <View style={tw`mb-4`}>
        <FormField title="Password Corrente" keyboardType="password" icon="lock" placeholder="Vecchia Password" value={form.old_password} handleChangeText={(text: string) => { setForm({ ...form, old_password: text }) }} />
        {oldPasswordError && <Text style={tw`text-red-500 text-sm px-2 py-2`}>{oldPasswordError}</Text>}
        </View>
        <View style={tw`mb-4`}>
        <FormField title="Password" otherStyle="mb-4" keyboardType="password" icon="lock" placeholder="Nuova Password" value={form.password} handleChangeText={(text: string) => { setForm({ ...form, password: text }) }} />
        {passwordError && <Text style={tw`text-red-500 text-sm px-2 py-2`}>{passwordError}</Text>}
        </View>
        <View style={tw`mb-4`}>
        <FormField title="Ripeti Password" otherStyle="mb-4" keyboardType="password" icon="lock" placeholder="Ripeti Password" value={form.password2} handleChangeText={(text: string) => { setForm({ ...form, password2: text }) }} />
        {password2Error && <Text style={tw`text-red-500 text-sm px-2 py-2`}>{password2Error}</Text>}
        </View>
        <View style={tw`my-5 px-2`}>
        <ButtonForm
        disabled={form.password !== form.password2 || !form.password || !form.password2 || !form.old_password || isPending}
        containerStyle={`${form.password !== form.password2 || !form.password || !form.password2 || !form.old_password || isPending ? "opacity-50" : ""}`}
        title="Salva"
        textStyles="uppercase"
        isLoading={isPending}
        handlePress={handleUpdate}
      />
      </View>
    </ScrollView>
    {isSuccess && (
      <ToastComponent title="Password Modificata!" type="success" message="Password modificata con successo" />
    )}
    {isError && (
      <ToastComponent
        type="error"
        title="Errore nel cambiare la password!"
        message=""
      />
    )}
    {isPending && (
      <ToastComponent
        type="info"
        title="Caricamento in corso..."
        message=""
      />
    )}
    </SafeAreaView>
  )
}

export default password