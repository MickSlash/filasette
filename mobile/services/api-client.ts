import axios, { AxiosInstance, AxiosRequestConfig } from "axios";
import AuthStorage from "../auth/AuthStorage";
import { API_URL, fixMediaUrls } from "./config";

const axiosInstance : AxiosInstance = axios.create({
  baseURL: API_URL,
  headers: {
    Accept: "application/json",
  },
  timeout: 20000,
});

let cachedAuthToken: string | null = null;
let tokenLoaded = false;

const applyAuthToken = (token: string | null) => {
  if (token) {
    axiosInstance.defaults.headers.common["Authorization"] = `Token ${token}`;
  } else {
    delete axiosInstance.defaults.headers.common["Authorization"];
  }
};

// Da chiamare dopo login/logout per mantenere la cache sincronizzata con SecureStore
export const setCachedAuthToken = (token: string | null) => {
  cachedAuthToken = token;
  tokenLoaded = true;
  applyAuthToken(token);
};

const getAuthToken = async () => {
  if (tokenLoaded) return;
  const token = await AuthStorage.getToken();
  cachedAuthToken = token ?? null;
  tokenLoaded = true;
  applyAuthToken(cachedAuthToken);
}

// Ogni richiesta aspetta che il token sia stato letto: senza token l'API risponde come a un
// anonimo (niente preferiti né avanzamento), e quella risposta finirebbe nella cache.
axiosInstance.interceptors.request.use(async (config) => {
  await getAuthToken();
  if (cachedAuthToken && !config.headers.Authorization) {
    config.headers.Authorization = `Token ${cachedAuthToken}`;
  }
  return config;
});

axiosInstance.interceptors.response.use((response) => {
  response.data = fixMediaUrls(response.data);
  return response;
});


class APIClient<T> {
  endpoint: string;

  constructor(endpoint: string) {
    this.endpoint = endpoint;
    getAuthToken();
  }

  get_all = async () => {
    const response = await axiosInstance.get<T>(this.endpoint);
    return response.data;
  };

  get_data = async (data?: AxiosRequestConfig<T>) => {
    const response = await axiosInstance.get<T>(this.endpoint, data);
    return response.data;
  };

  post_data = async (data: T) => {
    const response = await axiosInstance.post<T>(this.endpoint, data);
    return response.data;
  };

  // Invio multipart (es. avatar): `formData` contiene già i file
  post_form = async (formData: FormData) => {
    const response = await axiosInstance.post<T>(this.endpoint, formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return response.data;
  };

  put_data = async (data: T) => {
    const response = await axiosInstance.put<T>(this.endpoint, data);
    return response.data;
  };

  patch_data = async (data: T) => {
    const response = await axiosInstance.patch<T>(this.endpoint, data);
    return response.data;
  };

  delete_data = async () => {
    const response = await axiosInstance.delete<T>(this.endpoint);
    return response.data;
  };
}

export default APIClient;
export { axiosInstance };
