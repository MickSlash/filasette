import { useQuery } from "@tanstack/react-query";
import { liveSearch } from "../services/api-services";

const fetchLiveSearch = async (searchTerm: string, signal?: AbortSignal) => {
    return await liveSearch.get_data({
        params: { q: searchTerm },
        signal
    });
};

const useLiveSearch = (searchTerm: string) => {
    return useQuery({
        queryKey: ["liveSearch", searchTerm],
        queryFn: ({ signal }) => fetchLiveSearch(searchTerm, signal),
        enabled: searchTerm.length > 0,
        staleTime: 5 * 60 * 1000,
        retry: false,
    });
};

export default useLiveSearch;
