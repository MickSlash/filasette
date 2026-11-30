import { useContext, useCallback } from "react";
import AuthContext from "./context";
import AuthStorage from "./AuthStorage";
import { getUserbyToken } from "../hooks/getUserbyToken";
import { setCachedAuthToken } from "../services/api-client";
import { logoutAPI } from "../services/api-services";

export const useAuth = () => {
  const { user, setUser } = useContext(AuthContext);

  const login = useCallback(async (authToken: string) => {
    try {
      const getUser = await getUserbyToken(authToken);
      setUser(getUser.data);
      AuthStorage.storeToken(authToken);
      setCachedAuthToken(authToken);
    } catch (error) {
      console.log(error);
    }
  }, [setUser]);

  const logout = useCallback(async () => {
    try {
      // Invalida il token sul server
      await logoutAPI.post_data({});
    } catch (error) {
      console.error('Error during logout:', error);
    }

    setUser(null);
    AuthStorage.removeToken();
    setCachedAuthToken(null);
  }, [setUser]);

  return { user, logout, login };
};
