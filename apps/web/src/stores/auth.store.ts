import { create } from 'zustand';

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  emailVerified: boolean;
  platformRoles?: string[];
}

interface AuthState {
  accessToken: string | null;
  user: UserProfile | null;
  setSession: (accessToken: string, user: UserProfile) => void;
  setAccessToken: (accessToken: string) => void;
  setUser: (user: UserProfile) => void;
  clearAuth: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  accessToken: null,
  user: null,
  setSession: (accessToken, user) => set({ accessToken, user }),
  setAccessToken: (accessToken) => set({ accessToken }),
  setUser: (user) => set({ user }),
  clearAuth: () => set({ accessToken: null, user: null }),
}));
