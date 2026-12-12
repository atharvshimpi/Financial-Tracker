import { sqliteTable, text, integer, real, primaryKey, index, uniqueIndex } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";

export const categories = sqliteTable("categories", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  type: text("type", { enum: ["income", "expense"] }).notNull(),
  color: text("color").notNull().default("#6b7280"),
  icon: text("icon"),
  isDefault: integer("is_default", { mode: "boolean" }).notNull().default(false),
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`),
});

export const tags = sqliteTable("tags", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull().unique(),
  color: text("color").notNull().default("#6b7280"),
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`),
});

export const transactions = sqliteTable(
  "transactions",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name").notNull(),
    amount: real("amount").notNull(),
    type: text("type", { enum: ["income", "expense"] }).notNull(),
    categoryId: integer("category_id")
      .notNull()
      .references(() => categories.id),
    paymentMethod: text("payment_method", {
      enum: ["cash", "upi", "credit_card"],
    })
      .notNull()
      .default("upi"),
    notes: text("notes"),
    transactionDate: integer("transaction_date", { mode: "timestamp" }).notNull(),
    isRecurring: integer("is_recurring", { mode: "boolean" }).notNull().default(false),
    recurringFrequency: text("recurring_frequency", {
      enum: ["daily", "weekly", "monthly", "yearly"],
    }),
    recurringNextDue:   text("recurring_next_due"),    // "YYYY-MM-DD"
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [
    index("idx_transactions_date").on(t.transactionDate),
    index("idx_transactions_type_date").on(t.type, t.transactionDate),
    index("idx_transactions_category").on(t.categoryId),
    index("idx_transactions_recurring_due").on(t.isRecurring, t.recurringNextDue),
  ]
);

export const appNotifications = sqliteTable(
  "app_notifications",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    recurringTransactionId: integer("recurring_transaction_id")
      .notNull()
      .references(() => transactions.id, { onDelete: "cascade" }),
    title:    text("title").notNull(),
    body:     text("body").notNull(),
    dueDate:  text("due_date").notNull(),   // "YYYY-MM-DD" — used to prevent duplicate entries
    isRead:   integer("is_read", { mode: "boolean" }).notNull().default(false),
    isDismissed: integer("is_dismissed", { mode: "boolean" }).notNull().default(false),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [
    uniqueIndex("idx_app_notifications_tx_due").on(t.recurringTransactionId, t.dueDate),
    index("idx_app_notifications_unread").on(t.isRead),
  ]
);

export const transactionTags = sqliteTable(
  "transaction_tags",
  {
    transactionId: integer("transaction_id")
      .notNull()
      .references(() => transactions.id, { onDelete: "cascade" }),
    tagId: integer("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
  },
  (t) => [
    primaryKey({ columns: [t.transactionId, t.tagId] }),
    index("idx_transaction_tags_tag_id").on(t.tagId),
  ]
);

export type Category = typeof categories.$inferSelect;
export type NewCategory = typeof categories.$inferInsert;
export type Tag = typeof tags.$inferSelect;
export type NewTag = typeof tags.$inferInsert;
export type Transaction = typeof transactions.$inferSelect;
export type NewTransaction = typeof transactions.$inferInsert;
export type TransactionTag = typeof transactionTags.$inferSelect;
export type AppNotification = typeof appNotifications.$inferSelect;
