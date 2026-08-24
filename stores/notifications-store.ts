import { create } from "zustand";
import { getUnreadNotificationCount } from "@/db/queries";

type NotificationsStore = {
  migrationsReady: boolean;
  unreadCount: number;
  setMigrationsReady: () => void;
  refreshUnreadCount: () => Promise<void>;
};

export const useNotificationsStore = create<NotificationsStore>((set, get) => ({
  migrationsReady: false,
  unreadCount: 0,
  setMigrationsReady: () => set({ migrationsReady: true }),
  refreshUnreadCount: async () => {
    if (!get().migrationsReady) return;
    try {
      const count = await getUnreadNotificationCount();
      set({ unreadCount: count });
    } catch {
      // DB not fully ready yet
    }
  },
}));
