import { create } from "zustand";
import type { TransactionWithMeta } from "@/db/queries";
import type { RecurringFrequency } from "@/lib/dates";

export type RecurringLogSource = {
  recurringTransactionId: number;
  frequency: RecurringFrequency | null;
  name: string;
  amount: number;
  notificationId?: number;
};

type EditStore = {
  pending: TransactionWithMeta | null;
  setPending: (tx: TransactionWithMeta | null) => void;
  template: TransactionWithMeta | null;
  setTemplate: (tx: TransactionWithMeta | null) => void;
  recurringSource: RecurringLogSource | null;
  setRecurringSource: (src: RecurringLogSource | null) => void;
};

export const useEditStore = create<EditStore>((set) => ({
  pending: null,
  setPending: (tx) => set({ pending: tx }),
  template: null,
  setTemplate: (tx) => set({ template: tx }),
  recurringSource: null,
  setRecurringSource: (src) => set({ recurringSource: src }),
}));
