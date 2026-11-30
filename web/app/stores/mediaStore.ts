import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface MediaPreferencesState {
  favorites: number[];
  watchlist: number[];
  toggleFavorite: (id: number) => void;
  toggleWatchlist: (id: number) => void;
  isFavorite: (id: number) => boolean;
  isInWatchlist: (id: number) => boolean;
}

export const useMediaStore = create<MediaPreferencesState>()(
  persist(
    (set, get) => ({
      favorites: [],
      watchlist: [],
      toggleFavorite: (id) =>
        set((s) => ({
          favorites: s.favorites.includes(id)
            ? s.favorites.filter((f) => f !== id)
            : [...s.favorites, id],
        })),
      toggleWatchlist: (id) =>
        set((s) => ({
          watchlist: s.watchlist.includes(id)
            ? s.watchlist.filter((w) => w !== id)
            : [...s.watchlist, id],
        })),
      isFavorite: (id) => get().favorites.includes(id),
      isInWatchlist: (id) => get().watchlist.includes(id),
    }),
    { name: 'media-preferences' }
  )
);
