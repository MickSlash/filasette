import { apiUrl } from "~/utils/lcApi.server";
import type { AnimeResult, AnimeApiResponse } from "../types/anime";

const API_BASE_URL = apiUrl("anime/"); // API Base URL

export async function getAnimeList({ page = 1 }: { page?: number }): Promise<AnimeApiResponse> {
    const response = await fetch(`${API_BASE_URL}?page=${page}`);
    if (!response.ok) {
        throw new Response('Impossibile recuperare lista Anime', { status: response.status });
    }
    return response.json();
}

export async function getAnimeBySlug(slug: string): Promise<AnimeResult | null> {
    const response = await fetch(`${API_BASE_URL}${slug}/`);
    if (response.status === 404) {
        return null; // Anime not found
    }
    if (!response.ok) {
        throw new Response('Impossibile recuperare i dettagli dell\'Anime', { status: response.status });
    }
    return response.json();
}