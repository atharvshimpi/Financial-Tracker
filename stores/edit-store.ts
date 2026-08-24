import { create } from "zustand";
import type { TransactionWithMeta } from "@/db/queries";

type EditStore = {
  pending: TransactionWithMeta | null;
  setPending: (tx: TransactionWithMeta | null) => void;
  template: TransactionWithMeta | null;
  setTemplate: (tx: TransactionWithMeta | null) => void;
};

export const useEditStore = create<EditStore>((set) => ({
  pending: null,
  setPending: (tx) => set({ pending: tx }),
  template: null,
  setTemplate: (tx) => set({ template: tx }),
}));
