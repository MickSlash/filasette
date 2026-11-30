import { useInfiniteQuery, keepPreviousData } from "@tanstack/react-query";
import  { getLatestMedia } from "../services/api-services";
import { FetchResponse,MediaProps } from "../types/types";

const useLastestMedia = () => {
    return useInfiniteQuery<FetchResponse<MediaProps>, Error>({
        queryKey: ["ultimi_caricamenti"],
        queryFn: ({pageParam}) => getLatestMedia.get_data({
            params: {
                page: pageParam
            }
        }),
        initialPageParam: 1,
        getNextPageParam: (lastPage, pages) => {
            return lastPage?.next ? pages.length + 1 : undefined
          },
        placeholderData: keepPreviousData,
        staleTime: 10 * 60 * 1000 // 10 minuti,
    })
}

export default useLastestMedia;