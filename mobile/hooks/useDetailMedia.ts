import { useQuery } from "@tanstack/react-query";
import { getDetailMedia } from "../services/api-services";
import { MediaProps } from "../types/types";

const useDetailMedia = (absolute_url: string) => {
    return useQuery({
        queryKey: ["detail_media", absolute_url],
        queryFn: getDetailMedia(absolute_url).get_all,
        staleTime: 60 * 60 * 24 * 1000, // 1 day in milliseconds
        gcTime: 2 * 60 * 60 * 24 * 1000, // 2 days
        retry: 2,
        retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 30000),
        enabled: !!absolute_url, // Only run query if we have a valid URL
    })
}

export default useDetailMedia;