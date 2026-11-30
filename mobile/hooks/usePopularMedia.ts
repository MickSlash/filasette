import { useInfiniteQuery, keepPreviousData } from "@tanstack/react-query";
import { getPopularMedia } from "../services/api-services";
import { FetchResponse, MediaProps } from "../types/types";

const usePopularMedia = () => {
    return useInfiniteQuery<FetchResponse<MediaProps>, Error>({
        queryKey: ["popolari"],
        queryFn: ({ pageParam }) => getPopularMedia.get_data({
            params: {
                page: pageParam
            }
        }),
        initialPageParam: 1,
        getNextPageParam: (lastPage, pages) => {
            return lastPage?.next ? pages.length + 1 : undefined
        },
        placeholderData: keepPreviousData,
        staleTime: 10 * 60 * 1000, // 10 minuti
        // Enhanced privacy and performance settings
        networkMode: 'offlineFirst', // Use offline data if available
        refetchOnWindowFocus: false, // Prevent unnecessary refetches
        refetchOnMount: false, // Use cached data on mount
    })
}

export default usePopularMedia;