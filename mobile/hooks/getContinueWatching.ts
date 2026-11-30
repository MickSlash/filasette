import { useQuery } from "@tanstack/react-query";
import { getContinueWatching } from "../services/api-services";

const useContinueWatching = () => {
    return useQuery({
        queryKey: ["continue_watching"],
        queryFn: async () => (await getContinueWatching.get_data()).elementi,
        staleTime: 5 * 60 * 1000, // 5 minutes in milliseconds
        gcTime: 10 * 60 * 1000, // 10 minutes
        retry: 2,
        retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 30000),
    })
}

export default useContinueWatching;
