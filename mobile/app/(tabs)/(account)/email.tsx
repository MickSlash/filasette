import { View, Text, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import tw from "twrnc";
import FormField from "../../../components/login/FormField";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "../../../auth/useAuth";
import ButtonForm from "../../../components/login/ButtonForm";
import useUpdateEmailUserMutation from "../../../hooks/updateProfile";
import ToastComponent from "../../../components/ToastComponent";

const email = () => {
  const [form, setForm] = useState({ username: "", email: "", password_attuale: "" });
  const [noUsernameChange, setNoUsernameChange] = useState(true);
  const [noEmailChange, setNoEmailChange] = useState(true);
  const { user } = useAuth();
  const { updateProfile, isSuccess, isPending, error } =
    useUpdateEmailUserMutation();

  const handleChangeText = (text: string, key: string) => {
    
    if (key === "username") {
      if (text === user?.user || text === "") {
        setNoUsernameChange(true);
      } else {
        setNoUsernameChange(false);
      }
    } else if (key === "email") {
      if (text === user?.email || text === "") {
        setNoEmailChange(true);
      } else {
        setNoEmailChange(false);
      }
    }
    setForm({ ...form, [key]: text });
  };

  useEffect(() => {
    if (user) {
      setForm({ ...form, username: user.user, email: user.email });
    }
  }, [user]);


  const handleUpdate = () => {
    if (!form.email && !form.username) return;
    const username = noUsernameChange ? undefined : form.username;
    if (user!.email === form.email && noEmailChange) {
        updateProfile({ username });
    } else {
        // Per cambiare l'email l'API chiede la password attuale
        updateProfile({ email: form.email, username, password_attuale: form.password_attuale });
    }
  };

  return (
    <SafeAreaView style={tw`flex-1 bg-black`}>
      <ScrollView contentContainerStyle={tw`pt-10`}>
        <FormField
          icon="email-outline"
          value={form.email}
          handleChangeText={(text: string) => {
            handleChangeText(text, "email")
          }}
          title="Email"
          placeholder="Inserisci la tua email"
          keyboardType="email-address"
          otherStyle="mb-10"
        />
        <FormField
          maxLength={15}
          value={form.username}
          icon="account-circle"
          handleChangeText={(text: string) => {
            handleChangeText(text, "username")
          }}
          title="Username"
          placeholder="Inserisci il nome del profilo"
          keyboardType="default"
          otherStyle="mb-10"
        />
        {!noEmailChange && (
          <FormField
            value={form.password_attuale}
            icon="lock"
            handleChangeText={(text: string) => {
              setForm({ ...form, password_attuale: text })
            }}
            title="Password Corrente"
            placeholder="Necessaria per cambiare l'email"
            keyboardType="password"
            otherStyle="mb-10"
          />
        )}
      </ScrollView>
      <View style={tw`px-2`}>
      <ButtonForm
        disabled={(noEmailChange && noUsernameChange) || (!noEmailChange && !form.password_attuale)}
        containerStyle={`my-5 ${(noEmailChange && noUsernameChange) || (!noEmailChange && !form.password_attuale) ? "opacity-50" : ""}`}
        title="Salva"
        textStyles="uppercase"
        isLoading={isPending}
        handlePress={handleUpdate}
      />
      </View>
      {/* Toast */}
      {error && (
        <ToastComponent
          type="error"
          title="Errore!"
          message="😭😭😭"
        />
      )}
      {isPending && (
        <ToastComponent
          type="info"
          title="Caricamento in corso..."
          message="🤔🤔🤔"
        />
      )}
      {isSuccess && (
        <ToastComponent
          type="success"
          title="Profilo aggiornato!"
          message="😎😎😎"
        />
      )}
    </SafeAreaView>
  );
};

export default email;
