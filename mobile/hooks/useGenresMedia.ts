import { useQuery } from "@tanstack/react-query";
import { getMediaByGenre } from "../services/api-services";

const useGenresMedia = (media_type: string, genere: string) => {
    return useQuery({
        queryKey: ["media", media_type, genere],
        queryFn: () => getMediaByGenre(media_type).get_data({ params: { generi: genere } }),
        staleTime: 60 * 60 * 24 * 1000, // 1 day in milliseconds
        gcTime: 2 * 60 * 60 * 24 * 1000, // 2 days
        retry: 2,
        retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 30000),
        enabled: !!media_type && !!genere, // Only run if both params are provided
    })
}

export default useGenresMedia;
