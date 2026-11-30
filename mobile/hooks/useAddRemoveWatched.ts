import { useMutation } from "@tanstack/react-query";
import { addDeleteWatched } from "../services/api-services";
import { queryClient } from "../queryClient";

const useAddRemoveWatchedMutation = () => {
    return useMutation({
        mutationKey: ["addRemoveWatched"],
        mutationFn: async (params: { tipo: "film" | "serietv" | "anime", id: number, visto: boolean }) => {
            const response = await addDeleteWatched().post_data({ tipo: params.tipo, id: params.id, visto: params.visto });
            return response;
        }, 
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["detail_media"] });
            queryClient.invalidateQueries({ queryKey: ["watched"] });
            queryClient.invalidateQueries({ queryKey: ["continue_watching"] });
        }
    })
}

export default useAddRemoveWatchedMutation;
