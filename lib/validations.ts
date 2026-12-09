import { z } from "zod";

// Zod v4: error messages use `error:` not `required_error:`.
// No .default() here — defaults belong in useForm's defaultValues.

export const transactionSchema = z.object({
  name: z.string().trim().min(1, "Transaction name is required"),
  amount: z
    .string()
    .trim()
    .min(1, "Amount is required")
    .refine(
      (v) => {
        if (!/^\d+(?:\.\d{1,2})?$/.test(v)) return false;
        const n = Number(v);
        return Number.isFinite(n) && n > 0 && n <= 1_000_000_000;
      },
      "Enter a valid amount greater than 0"
    ),
  type: z.enum(["income", "expense"]),
  categoryId: z.number({ error: "Please select a category" }),
  paymentMethod: z.enum(["cash", "upi", "credit_card"]),
  tagIds: z.array(z.number()),
  notes: z.string().optional(),
  transactionDate: z.date(),
  isRecurring: z.boolean(),
  recurringFrequency: z.enum(["daily", "weekly", "monthly", "yearly"]).optional(),
  recurringNextDue: z.string().optional(),
}).superRefine((data, ctx) => {
  if (data.isRecurring && !data.recurringFrequency) {
    ctx.addIssue({
      code: "custom",
      path: ["recurringFrequency"],
      message: "Please select a recurring frequency",
    });
  }
  if (data.isRecurring && !data.recurringNextDue) {
    ctx.addIssue({
      code: "custom",
      path: ["recurringNextDue"],
      message: "Please select the next due date",
    });
  }
});

// Separate hand-written form type so categoryId can start as undefined
// (before the user picks one) while still being required by the schema.
export type TransactionFormValues = {
  name: string;
  amount: string;
  type: "income" | "expense";
  categoryId: number | undefined;
  paymentMethod: "cash" | "upi" | "credit_card";
  tagIds: number[];
  notes?: string;
  transactionDate: Date;
  isRecurring: boolean;
  recurringFrequency?: "daily" | "weekly" | "monthly" | "yearly";
  recurringNextDue?: string;
};

export const categorySchema = z.object({
  name: z.string().trim().min(1, "Category name is required").max(30),
  type: z.enum(["income", "expense"]),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Invalid color"),
  icon: z.string().optional(),
});

export const tagSchema = z.object({
  name: z
    .string()
    .min(1, "Tag name is required")
    .max(20)
    .regex(/^\S.*\S$|^\S$/, "Tag name cannot start or end with a space"),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Invalid color"),
});
