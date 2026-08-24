import { eq, and, sql } from "drizzle-orm";
import { db } from "./index";
import { categories } from "./schema";

const DEFAULT_CATEGORIES = [
  // Expense categories
  { name: "Food & Dining",     type: "expense" as const, color: "#f97316", icon: "restaurant-outline",   isDefault: true },
  { name: "Transportation",    type: "expense" as const, color: "#3b82f6", icon: "car-outline",           isDefault: true },
  { name: "Shopping",          type: "expense" as const, color: "#ec4899", icon: "bag-handle-outline",    isDefault: true },
  { name: "Entertainment",     type: "expense" as const, color: "#8b5cf6", icon: "film-outline",          isDefault: true },
  { name: "Bills & Utilities", type: "expense" as const, color: "#ef4444", icon: "flash-outline",         isDefault: true },
  { name: "Healthcare",        type: "expense" as const, color: "#14b8a6", icon: "medical-outline",       isDefault: true },
  { name: "Education",         type: "expense" as const, color: "#0ea5e9", icon: "school-outline",        isDefault: true },
  { name: "Vacation",          type: "expense" as const, color: "#f59e0b", icon: "airplane-outline",      isDefault: true },
  { name: "Groceries",         type: "expense" as const, color: "#65a30d", icon: "cart-outline",          isDefault: true },
  { name: "Investment",        type: "expense" as const, color: "#eab308", icon: "trending-up-outline",   isDefault: true },
  { name: "Rent",              type: "expense" as const, color: "#6366f1", icon: "home-outline",          isDefault: true },
  { name: "Personal Care",     type: "expense" as const, color: "#d946ef", icon: "sparkles-outline",      isDefault: true },
  { name: "Miscellaneous",     type: "expense" as const, color: "#6b7280", icon: "apps-outline",          isDefault: true },
  // Income categories
  { name: "Salary",            type: "income" as const,  color: "#22c55e", icon: "briefcase-outline",     isDefault: true },
  { name: "Freelance",         type: "income" as const,  color: "#10b981", icon: "laptop-outline",        isDefault: true },
  { name: "Business",          type: "income" as const,  color: "#84cc16", icon: "business-outline",      isDefault: true },
  { name: "Interests",         type: "income" as const,  color: "#06b6d4", icon: "analytics-outline",     isDefault: true },
  { name: "Gift",              type: "income" as const,  color: "#f43f5e", icon: "gift-outline",          isDefault: true },
  { name: "Other Income",      type: "income" as const,  color: "#64748b", icon: "cash-outline",          isDefault: true },
];

export async function seedDefaultCategories() {
  const existing = await db.select({ id: categories.id }).from(categories).limit(1);
  if (existing.length > 0) return;
  await db.insert(categories).values(DEFAULT_CATEGORIES);
}

// Updates icons for existing default categories from emoji → Ionicons names.
export async function migrateDefaultCategoryIcons() {
  for (const cat of DEFAULT_CATEGORIES) {
    await db
      .update(categories)
      .set({ icon: cat.icon })
      .where(eq(categories.name, cat.name));
  }
}

// Ensures the recurring + notifications schema columns exist regardless of migration state.
// Uses try-catch for ALTER TABLE (fails silently when column already exists) and
// CREATE TABLE IF NOT EXISTS for the notifications table — idempotent on every startup.
export async function ensureRecurringSchema() {
  try {
    await db.run(sql`ALTER TABLE transactions ADD COLUMN recurring_frequency TEXT`);
  } catch { /* already exists */ }
  try {
    await db.run(sql`ALTER TABLE transactions ADD COLUMN recurring_next_due TEXT`);
  } catch { /* already exists */ }

  await db.run(sql`CREATE TABLE IF NOT EXISTS app_notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
    recurring_transaction_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    due_date TEXT NOT NULL,
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL DEFAULT (unixepoch()),
    FOREIGN KEY (recurring_transaction_id) REFERENCES transactions(id) ON DELETE CASCADE
  )`);
}

// Applies category changes introduced in v2: rename Travel→Vacation, move Investment
// to expense, add Groceries (expense) and Interests (income).
export async function migrateCategories_v2() {
  // Rename Travel → Vacation
  await db
    .update(categories)
    .set({ name: "Vacation" })
    .where(and(eq(categories.name, "Travel"), eq(categories.type, "expense")));

  // Move Investment from income → expense
  await db
    .update(categories)
    .set({ type: "expense" })
    .where(and(eq(categories.name, "Investment"), eq(categories.type, "income")));

  // Add Groceries if absent
  const hasGroceries = await db
    .select({ id: categories.id })
    .from(categories)
    .where(eq(categories.name, "Groceries"));
  if (hasGroceries.length === 0) {
    await db.insert(categories).values({
      name: "Groceries", type: "expense", color: "#65a30d",
      icon: "cart-outline", isDefault: true,
    });
  }

  // Add Interests if absent
  const hasInterests = await db
    .select({ id: categories.id })
    .from(categories)
    .where(eq(categories.name, "Interests"));
  if (hasInterests.length === 0) {
    await db.insert(categories).values({
      name: "Interests", type: "income", color: "#06b6d4",
      icon: "analytics-outline", isDefault: true,
    });
  }
}
