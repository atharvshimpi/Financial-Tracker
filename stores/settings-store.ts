import { create } from "zustand";
import * as SecureStore from "expo-secure-store";
import { toLocalDateStr } from "@/lib/dates";

const CYCLE_START_KEY = "ft_cycle_start";
const CYCLE_END_KEY   = "ft_cycle_end";

type CycleStore = {
  cycleStart: string | null; // "YYYY-MM-DD"
  cycleEnd:   string | null; // "YYYY-MM-DD" | null = open-ended (start → today)
  loadCycleSettings: () => Promise<void>;
  setCycleStart:     (date: string) => Promise<void>;
  setCycleEnd:       (date: string | null) => Promise<void>;
  startCycleToday:   () => Promise<void>;
  clearCycle:        () => Promise<void>;
};

export const useCycleStore = create<CycleStore>((set) => ({
  cycleStart: null,
  cycleEnd:   null,

  loadCycleSettings: async () => {
    const [start, end] = await Promise.all([
      SecureStore.getItemAsync(CYCLE_START_KEY),
      SecureStore.getItemAsync(CYCLE_END_KEY),
    ]);
    set({ cycleStart: start ?? null, cycleEnd: end ?? null });
  },

  setCycleStart: async (date) => {
    await SecureStore.setItemAsync(CYCLE_START_KEY, date);
    set({ cycleStart: date });
  },

  setCycleEnd: async (date) => {
    if (date) {
      await SecureStore.setItemAsync(CYCLE_END_KEY, date);
    } else {
      await SecureStore.deleteItemAsync(CYCLE_END_KEY);
    }
    set({ cycleEnd: date });
  },

  startCycleToday: async () => {
    const today = toLocalDateStr(new Date());
    await SecureStore.setItemAsync(CYCLE_START_KEY, today);
    await SecureStore.deleteItemAsync(CYCLE_END_KEY);
    set({ cycleStart: today, cycleEnd: null });
  },

  clearCycle: async () => {
    await Promise.all([
      SecureStore.deleteItemAsync(CYCLE_START_KEY),
      SecureStore.deleteItemAsync(CYCLE_END_KEY),
    ]);
    set({ cycleStart: null, cycleEnd: null });
  },
}));
