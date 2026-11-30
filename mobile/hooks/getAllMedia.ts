import { useInfiniteQuery, keepPreviousData } from "@tanstack/react-query";
import  { getAllMedia } from "../services/api-services";
import { FetchResponse,MediaProps, MediaQuery } from "../types/types";

const useFetchAllMedia = (media: string,mediaQuery: MediaQuery) => {
    // Normalizza la queryKey rimuovendo parametri vuoti per ottimizzare la cache
    const normalizedQuery = {
        ...(mediaQuery.voto && mediaQuery.voto > 0 && { voto: mediaQuery.voto }),
        ...(mediaQuery.generi?.length && { generi: mediaQuery.generi }),
        ...(mediaQuery.order_by && { order_by: mediaQuery.order_by })
    };

    return useInfiniteQuery<FetchResponse<MediaProps>, Error>({
        queryKey: ["lista_media", media, normalizedQuery],
        queryFn: ({pageParam}) => getAllMedia(media).get_data({
            params: {
                page: pageParam,
                // voto=0 escluderebbe i titoli senza voto: si manda solo se impostato
                voto: mediaQuery.voto || undefined,
                generi: mediaQuery.generi?.join(),
                order_by: mediaQuery.order_by
            }
        }),
        initialPageParam: 1,
        getNextPageParam: (lastPage, pages) => {
            return lastPage?.next ? pages.length + 1 : undefined
          },
        placeholderData: keepPreviousData,
        staleTime: 60 * 60 * 1000, // 1 ora
        gcTime: 60 * 60 * 1000 * 2, // 2 ore - mantiene i dati in cache più a lungo
    })
}

export default useFetchAllMedia;