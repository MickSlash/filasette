import { useMutation } from "@tanstack/react-query";
import { changePasswordAPI } from "../services/api-services";

interface PasswordProps {
    password_attuale: string;
    nuova_password: string;
}

const useChangePassword = () => {
    return useMutation({
      mutationKey: ["changePassword"],
      mutationFn: async (new_password: PasswordProps) => {
          const response = await changePasswordAPI.post_data(new_password);
          return response;
      },
    });
  }

export default useChangePassword;
