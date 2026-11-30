import { useMutation } from "@tanstack/react-query";
import { changeEmailAPI, changeUsernameAPI } from "../services/api-services";
import { UpdateProfileHook } from "../types/types";
import { useContext } from "react";
import AuthContext from "../auth/context";
import Toast from 'react-native-toast-message';

interface UserProps {
    email?: string;
    username?: string;
    // Richiesta dall'API per cambiare l'email
    password_attuale?: string;
}

const useUpdateEmailUserMutation = (): UpdateProfileHook<UserProps> => {
    const { user, setUser } = useContext(AuthContext);
    const { mutate, isPending, error, isSuccess, reset } = useMutation({
      mutationKey: ["updateProfile"],
      mutationFn: async (user: UserProps) => {
          // L'API ha due endpoint: username (POST /my_profile/username/) ed email (POST /my_profile/email/)
          let response;
          if (user.username) {
              response = await changeUsernameAPI.post_data({ username: user.username } as any);
          }
          if (user.email) {
              response = await changeEmailAPI.post_data({ email: user.email, password_attuale: user.password_attuale } as any);
          }
          return response;
      },
      onError: () => {
        // Error display is handled via `error` state in the component (ToastComponent)
      },
      onSuccess: (data, variables, context) => {
        setUser({ ...user!, user: variables.username || user!.user, email: variables.email || user!.email });
        
        // Success toast is handled in the component
      }
    });
  
    const updateProfile = (userData: UserProps) => {
        mutate(userData);
    };
  
    return { updateProfile, isSuccess, isPending, error, reset };
  }

export default useUpdateEmailUserMutation;