import { create } from "zustand";
import * as SecureStore from "expo-secure-store";

const ONBOARDED_KEY = "ft_onboarded";

type AppStore = {
  // null = still reading SecureStore, true/false = known
  isOnboarded: boolean | null;
  isLocked: boolean;

  checkOnboardingStatus: () => Promise<void>;
  markOnboarded: () => Promise<void>;
  lock: () => void;
  unlock: () => void;
};

export const useAppStore = create<AppStore>((set) => ({
  isOnboarded: null,
  isLocked: true,

  checkOnboardingStatus: async () => {
    const value = await SecureStore.getItemAsync(ONBOARDED_KEY);
    set({ isOnboarded: value === "true" });
  },

  markOnboarded: async () => {
    await SecureStore.setItemAsync(ONBOARDED_KEY, "true");
    set({ isOnboarded: true });
  },

  lock: () => set({ isLocked: true }),
  unlock: () => set({ isLocked: false }),
}));
