import { useMutation } from "@tanstack/react-query";
import { addDeleteLike } from "../services/api-services";
import { queryClient } from "../queryClient";

const useAddDeleteLikeMutation = () => {
    return useMutation({
        mutationKey: ["addDeleteLike"],
        mutationFn: async (params: { action: "ADD" | "REMOVE", media_type: "film" | "serietv" | "anime", media_id: number }) => {
            const response = await addDeleteLike(params.action).post_data({ media_type: params.media_type, media_id: params.media_id });
            return response;
        },
        retry: 2,
        retryDelay: 1000,
        onSuccess () {
            // Invalida le cache correlate quando cambia lo stato dei like
            queryClient.invalidateQueries({ queryKey: ["detail_media"] });
            queryClient.invalidateQueries({ queryKey: ["favorite"] });
        }
    })
}

export default useAddDeleteLikeMutation;
