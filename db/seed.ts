import { eq, and, sql } from "drizzle-orm";
import { db, sqlite } from "./index";
import { categories } from "./schema";

// Note: drizzle/meta/_journal.json entry 0001 has an older `when` timestamp than 0000,
// so existing devices rely on ensureRecurringSchema() rather than bumping 0001's timestamp
// (which would trigger "duplicate column name: recurring_frequency" crashes on upgrade).
const CURRENT_BOOTSTRAP_VERSION = 3;

const IONICON_NAME_RE = /^[a-z0-9-]+$/;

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

// Updates icons for existing default categories from legacy emoji → Ionicons names,
// without overwriting icons already customized by the user.
export async function migrateDefaultCategoryIcons() {
  const defaultByName = new Map(DEFAULT_CATEGORIES.map((c) => [c.name, c]));
  const existing = await db.select().from(categories);
  for (const row of existing) {
    const def = defaultByName.get(row.name);
    if (!def) continue;
    if (!row.icon || !IONICON_NAME_RE.test(row.icon)) {
      await db
        .update(categories)
        .set({ icon: def.icon })
        .where(eq(categories.id, row.id));
    }
  }
}

// Ensures the recurring + notifications schema columns exist regardless of migration state.
export async function ensureRecurringSchema() {
  const cols = sqlite.getAllSync<{ name: string }>("PRAGMA table_info(transactions);");
  const colNames = new Set(cols.map((c) => c.name));

  if (!colNames.has("recurring_frequency")) {
    await db.run(sql`ALTER TABLE transactions ADD COLUMN recurring_frequency TEXT`);
  }
  if (!colNames.has("recurring_next_due")) {
    await db.run(sql`ALTER TABLE transactions ADD COLUMN recurring_next_due TEXT`);
  }

  await db.run(sql`CREATE TABLE IF NOT EXISTS app_notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
    recurring_transaction_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    due_date TEXT NOT NULL,
    is_read INTEGER NOT NULL DEFAULT 0,
    is_dismissed INTEGER NOT NULL DEFAULT 0,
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

// Removes orphan join/notification rows and reassigns any transactions pointing to
// deleted categories (left behind from before PRAGMA foreign_keys = ON was enabled).
export async function cleanupOrphanRows() {
  await db.run(sql`
    DELETE FROM transaction_tags
    WHERE transaction_id NOT IN (SELECT id FROM transactions)
       OR tag_id NOT IN (SELECT id FROM tags)
  `);

  await db.run(sql`
    DELETE FROM app_notifications
    WHERE recurring_transaction_id NOT IN (SELECT id FROM transactions)
  `);

  const allCats = await db.select().from(categories);
  const expenseFallback =
    allCats.find((c) => c.type === "expense" && c.name === "Miscellaneous") ??
    allCats.find((c) => c.type === "expense");
  if (expenseFallback) {
    await db.run(sql`
      UPDATE transactions
      SET category_id = ${expenseFallback.id}
      WHERE type = 'expense'
        AND category_id NOT IN (SELECT id FROM categories)
    `);
  }

  const incomeFallback =
    allCats.find((c) => c.type === "income" && c.name === "Other Income") ??
    allCats.find((c) => c.type === "income");
  if (incomeFallback) {
    await db.run(sql`
      UPDATE transactions
      SET category_id = ${incomeFallback.id}
      WHERE type = 'income'
        AND category_id NOT IN (SELECT id FROM categories)
    `);
  }
}

// Deduplicates pre-existing app_notifications rows and creates SQLite indexes idempotently.
export async function ensureIndexes() {
  await db.run(sql`
    DELETE FROM app_notifications
    WHERE id NOT IN (
      SELECT MIN(id) FROM app_notifications
      GROUP BY recurring_transaction_id, due_date
    )
  `);

  sqlite.execSync(`
    CREATE INDEX IF NOT EXISTS idx_transactions_date ON transactions(transaction_date);
    CREATE INDEX IF NOT EXISTS idx_transactions_type_date ON transactions(type, transaction_date);
    CREATE INDEX IF NOT EXISTS idx_transactions_category ON transactions(category_id);
    CREATE INDEX IF NOT EXISTS idx_transactions_recurring_due ON transactions(is_recurring, recurring_next_due);
    CREATE INDEX IF NOT EXISTS idx_transaction_tags_tag_id ON transaction_tags(tag_id);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_app_notifications_tx_due ON app_notifications(recurring_transaction_id, due_date);
    CREATE INDEX IF NOT EXISTS idx_app_notifications_unread ON app_notifications(is_read);
  `);
}

// Adds is_dismissed to app_notifications on existing devices so cleared reminders
// are not recreated by checkAndCreateDueNotifications().
export async function ensureNotificationDismissedColumn() {
  const cols = sqlite.getAllSync<{ name: string }>("PRAGMA table_info(app_notifications);");
  const colNames = new Set(cols.map((c) => c.name));
  if (!colNames.has("is_dismissed")) {
    await db.run(sql`ALTER TABLE app_notifications ADD COLUMN is_dismissed INTEGER NOT NULL DEFAULT 0`);
  }
}

// Runs incremental startup seeding, schema fixups, orphan cleanup, and index creation
// gated by SQLite user_version.
export async function runDatabaseBootstrap() {
  const currentVersion =
    sqlite.getFirstSync<{ user_version: number }>("PRAGMA user_version;")?.user_version ?? 0;
  if (currentVersion >= CURRENT_BOOTSTRAP_VERSION) return;

  if (currentVersion < 1) {
    await ensureRecurringSchema();
    await seedDefaultCategories();
    await migrateDefaultCategoryIcons();
    await migrateCategories_v2();
    await cleanupOrphanRows();
  }

  if (currentVersion < 2) {
    await ensureIndexes();
  }

  if (currentVersion < 3) {
    await ensureNotificationDismissedColumn();
  }

  sqlite.execSync(`PRAGMA user_version = ${CURRENT_BOOTSTRAP_VERSION};`);
}
