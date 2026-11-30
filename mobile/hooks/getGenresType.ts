import { useQuery } from "@tanstack/react-query";
import { getGenresType } from "../services/api-services";
import { Generi } from "../types/types";



// L'API non ha un elenco pubblico dei generi: si raccolgono quelli dei titoli della prima pagina del catalogo
export const useGenresType = (type: "film" | "serietv" | "anime") => {
    return useQuery({
        queryKey: ["genres", type],
        queryFn: async () => {
            const page = await getGenresType(type).get_all();
            const genres = new Map<string, Generi>();
            page.results.forEach((media) => media.genere.forEach((genere) => genres.set(genere.genere, genere)));
            return [...genres.values()].sort((a, b) => a.genere.localeCompare(b.genere));
        },
        staleTime: 60 * 60 * 24 * 1000 // 1 day
    })
}
