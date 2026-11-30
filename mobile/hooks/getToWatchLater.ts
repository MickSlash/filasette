import { useQuery } from "@tanstack/react-query";
import { getPublicProfile } from "../services/api-services";
import { useAuth } from "../auth/useAuth";

const useWatchLater = () => {
    const { user } = useAuth();
    return useQuery({
        queryKey: ["watch_later", user?.user],
        queryFn: async () => (await getPublicProfile(user!.user).get_data()).da_guardare,
        enabled: Boolean(user?.user),
        staleTime: 10 * 60 * 1000, // 10 minutes
        gcTime: 30 * 60 * 1000, // 30 minutes
        retry: 2,
        retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 30000),
    })
}

export default useWatchLater;
