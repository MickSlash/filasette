import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { User } from "~/types/types";

interface AuthState {
    user: User | null;
    token: string | null;
    loading: boolean;
    setUser: (user: User | null) => void;
    setToken: (token: string | null) => void;
    setLoading: (loading: boolean) => void;
    clearSession: () => void;
}

export const useAuthStore = create<AuthState>()(
    persist(
        (set) => ({
            user: null,
            token: null,
            loading: true,
            setUser: (user: User | null) => set({ user }),
            setToken: (token: string | null) => set({ token }),
            setLoading: (loading: boolean) => set({ loading }),
            clearSession: () => set({ user: null, token: null }),
        }),
        {
            name: 'auth-storage',
        }
    )
); 