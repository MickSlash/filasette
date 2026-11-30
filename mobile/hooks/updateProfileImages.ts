import { useMutation } from "@tanstack/react-query";
import { editProfileAPI } from "../services/api-services";
import { User } from "../types/types";
import { UpdateProfileHook } from "../types/types";
import Toast from 'react-native-toast-message';

const useUpdateProfileMutation = (): UpdateProfileHook => {
    // const queryClient = useQueryClient();
    const { mutate, isPending, error, isSuccess, reset } = useMutation({
      mutationKey: ["updateProfileImages"],
      mutationFn: async (user: Partial<User>) => {
          // POST /api/my_profile/modifica/ (multipart): il file dell'avatar va nel campo `avatar`
          const uri = user.immagine_profilo!;
          const filename = uri.split("/").pop() || "avatar.jpg";
          const match = /\.(\w+)$/.exec(filename);
          const formData = new FormData();
          // @ts-ignore: in React Native un file si passa come { uri, name, type }
          formData.append("avatar", { uri, name: filename, type: match ? `image/${match[1]}` : "image" });
          const response = await editProfileAPI.post_form(formData);
          return response;
      },
      onError: (error) => {
        console.error("Errore aggiornamento avatar:", error);
        setTimeout(() => {
          Toast.show({
            type: 'error',
            text1: 'Errore di aggiornamento',
            text2: 'Impossibile salvare il nuovo avatar. Riprova più tardi.',
            position: 'top',
            autoHide: true,
            visibilityTime: 4000,
          });
        }, 200);
      },
      onSuccess: (data, variables) => {
        console.log("Profile updated successfully", data, variables);
        
        // Show success toast directly
        setTimeout(() => {
          Toast.show({
            type: 'success',
            text1: 'Avatar aggiornato con successo',
            text2: 'La tua nuova immagine profilo è ora attiva.',
            position: 'top',
            autoHide: true,
            visibilityTime: 3500,
          });
        }, 200);
      }
    });
  
    const updateProfile = (userData: Partial<User>) => {
        mutate(userData);
    };
  
    return { updateProfile, isSuccess, isPending, error, reset };
  }

export default useUpdateProfileMutation;