import { QueryClient } from "@tanstack/react-query";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Dati considerati "fresh" per 5 minuti
      staleTime: 5 * 60 * 1000,
      // Dati rimangono in cache per 24 ore per consentire il recupero offline istantaneo
      gcTime: 24 * 60 * 60 * 1000,
      // Riprova 2 volte in caso di errore
      retry: 2,
      // Non rifare query quando l'app torna in focus
      refetchOnWindowFocus: false,
      // Rifai query quando la rete torna online
      refetchOnReconnect: true,
      refetchInterval: false,
    },
    mutations: {
      retry: 1,
    },
  },
});

const asyncStoragePersister = createAsyncStoragePersister({
  storage: AsyncStorage,
  key: "FILASETTE_QUERY_CACHE",
  throttleTime: 1000,
});

export { queryClient, asyncStoragePersister };