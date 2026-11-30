import { useMutation } from "@tanstack/react-query";
import { postComment, deleteUpdateComment } from "../services/api-services";
import { queryClient } from "../queryClient";
import { Commenti } from "../types/types";

const usePostCommentMutation = (absolute_url: string) => {
    return useMutation({
        mutationKey: ["postComment", absolute_url],
        mutationFn: async (params: { commento: string }) => {
            const response = await postComment(absolute_url).post_data({ commento: params.commento });
            // 201 con il commento creato
            return response as Commenti;
        },
        retry: 2,
        retryDelay: 1000,
        onSuccess: () => {
            // Invalida la cache dei commenti per questo media
            queryClient.invalidateQueries({ queryKey: ["detail_media"] });
        }
    })
}

const useDeleteUpdateCommentMutation = (absolute_url: string, action: "UPDATE" | "REMOVE") => {
    return useMutation({
        mutationKey: ["updateDeleteComment", absolute_url, action],
        mutationFn: async (params: { commento: string, pk: number }) => {
            if (action === "UPDATE") {
                const response = await deleteUpdateComment(absolute_url, params.pk).patch_data({ commento: params.commento });
                return response;
            }else if (action === "REMOVE") {
                const response = await deleteUpdateComment(absolute_url, params.pk).delete_data();
                return response;    
            }
        },
        retry: 2,
        retryDelay: 1000,
        onSuccess: () => {
            // Invalida la cache dei commenti per questo media
            queryClient.invalidateQueries({ queryKey: ["detail_media"] });
        }
    })
}

export { usePostCommentMutation, useDeleteUpdateCommentMutation };
