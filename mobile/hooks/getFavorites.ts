import { useQuery } from "@tanstack/react-query";
import { getFavorite } from "../services/api-services";

const useFavorites = () => {
    return useQuery({
        queryKey: ["favorite"],
        queryFn: () => getFavorite.get_data(),
        staleTime: 10 * 60 * 1000, // 10 minutes
        gcTime: 30 * 60 * 1000, // 30 minutes
        retry: 2, // Secure client handles additional retry logic
        retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 30000),
        // Enhanced privacy settings
        networkMode: 'offlineFirst', // Use cached data when offline
        refetchOnWindowFocus: false, // Prevent tracking through focus events
    })
}

export default useFavorites;