import { and, desc, eq, gte, inArray, isNotNull, like, lte, or, sql } from "drizzle-orm";
import { db } from "./index";
import {
  categories,
  tags,
  transactions,
  transactionTags,
  appNotifications,
  type NewTransaction,
  type NewCategory,
  type NewTag,
  type AppNotification,
} from "./schema";
import {
  addFrequency,
  parseLocalDateStr,
  toLocalDateStr,
  type RecurringFrequency,
} from "@/lib/dates";

// ─── Categories ─────────────────────────────────────────────────────────────

export function getCategories(type?: "income" | "expense") {
  if (type) {
    return db.select().from(categories).where(eq(categories.type, type));
  }
  return db.select().from(categories);
}

export async function insertCategory(data: NewCategory) {
  const result = await db.insert(categories).values(data).returning();
  return result[0];
}

export async function deleteCategory(id: number) {
  await db.delete(categories).where(eq(categories.id, id));
}

export async function getTransactionCountByCategory(categoryId: number): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)` })
    .from(transactions)
    .where(eq(transactions.categoryId, categoryId));
  return Number(row?.count ?? 0);
}

export async function deleteCategoryAndReassign(
  fromCategoryId: number,
  toCategoryId: number
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx
      .update(transactions)
      .set({ categoryId: toCategoryId, updatedAt: new Date() })
      .where(eq(transactions.categoryId, fromCategoryId));
    await tx.delete(categories).where(eq(categories.id, fromCategoryId));
  });
}

export async function updateCategory(
  id: number,
  data: { name: string; color: string; icon: string }
): Promise<void> {
  await db.update(categories).set(data).where(eq(categories.id, id));
}

// ─── Tags ────────────────────────────────────────────────────────────────────

export function getTags() {
  return db.select().from(tags);
}

export async function insertTag(data: NewTag) {
  const result = await db.insert(tags).values(data).returning();
  return result[0];
}

export async function deleteTag(id: number) {
  await db.delete(tags).where(eq(tags.id, id));
}

export async function updateTag(
  id: number,
  data: { name: string; color: string }
): Promise<void> {
  await db.update(tags).set(data).where(eq(tags.id, id));
}

// ─── Transactions ────────────────────────────────────────────────────────────

export type TransactionWithMeta = {
  id: number;
  name: string;
  amount: number;
  type: "income" | "expense";
  paymentMethod: "cash" | "upi" | "credit_card";
  notes: string | null;
  transactionDate: Date;
  isRecurring: boolean;
  recurringFrequency: RecurringFrequency | null;
  recurringNextDue: string | null;
  createdAt: Date;
  categoryId: number;
  categoryName: string;
  categoryColor: string;
  categoryIcon: string | null;
  tagIds: number[];
  tagNames: string[];
};

export async function getTransactions(): Promise<TransactionWithMeta[]> {
  const rows = await db
    .select({
      id: transactions.id,
      name: transactions.name,
      amount: transactions.amount,
      type: transactions.type,
      paymentMethod: transactions.paymentMethod,
      notes: transactions.notes,
      transactionDate: transactions.transactionDate,
      isRecurring: transactions.isRecurring,
      recurringFrequency: transactions.recurringFrequency,
      recurringNextDue: transactions.recurringNextDue,
      createdAt: transactions.createdAt,
      categoryId: categories.id,
      categoryName: categories.name,
      categoryColor: categories.color,
      categoryIcon: categories.icon,
    })
    .from(transactions)
    .innerJoin(categories, eq(transactions.categoryId, categories.id))
    .orderBy(desc(transactions.transactionDate), desc(transactions.createdAt));

  if (rows.length === 0) return [];

  // Fetch tag associations in one query
  const txIds = rows.map((r) => r.id);
  const tagRows = await db
    .select({
      transactionId: transactionTags.transactionId,
      tagId: tags.id,
      tagName: tags.name,
    })
    .from(transactionTags)
    .innerJoin(tags, eq(transactionTags.tagId, tags.id))
    .where(inArray(transactionTags.transactionId, txIds));

  const tagMap = new Map<number, { ids: number[]; names: string[] }>();
  for (const row of tagRows) {
    if (!tagMap.has(row.transactionId)) {
      tagMap.set(row.transactionId, { ids: [], names: [] });
    }
    tagMap.get(row.transactionId)!.ids.push(row.tagId);
    tagMap.get(row.transactionId)!.names.push(row.tagName);
  }

  return rows.map((r) => ({
    ...r,
    tagIds: tagMap.get(r.id)?.ids ?? [],
    tagNames: tagMap.get(r.id)?.names ?? [],
  }));
}

export async function insertTransaction(
  data: Omit<NewTransaction, "id" | "createdAt" | "updatedAt">,
  tagIds: number[] = []
) {
  const uniqueTagIds = [...new Set(tagIds)];
  return db.transaction(async (tx) => {
    const result = await tx.insert(transactions).values(data).returning();
    const row = result[0];

    if (uniqueTagIds.length > 0) {
      await tx.insert(transactionTags).values(
        uniqueTagIds.map((tagId) => ({ transactionId: row.id, tagId }))
      );
    }

    return row;
  });
}

export async function deleteTransaction(id: number) {
  // transactionTags rows are deleted via ON DELETE CASCADE
  await db.delete(transactions).where(eq(transactions.id, id));
}

export async function deleteAllTransactions() {
  await db.delete(transactions);
}

export async function getTransactionById(id: number): Promise<{
  id: number;
  name: string;
  amount: number;
  type: "income" | "expense";
  categoryId: number;
  paymentMethod: "cash" | "upi" | "credit_card";
  notes: string | null;
  transactionDate: Date;
  isRecurring: boolean;
  recurringFrequency: RecurringFrequency | null;
  recurringNextDue: string | null;
  tagIds: number[];
} | null> {
  const rows = await db.select().from(transactions).where(eq(transactions.id, id));
  if (rows.length === 0) return null;
  const tx = rows[0];

  const tagRows = await db
    .select({ tagId: transactionTags.tagId })
    .from(transactionTags)
    .where(eq(transactionTags.transactionId, id));

  return { ...tx, tagIds: tagRows.map((r) => r.tagId) };
}

export async function updateTransaction(
  id: number,
  data: Omit<NewTransaction, "id" | "createdAt" | "updatedAt">,
  tagIds: number[] = []
) {
  const uniqueTagIds = [...new Set(tagIds)];
  await db.transaction(async (tx) => {
    await tx
      .update(transactions)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(transactions.id, id));

    await tx.delete(transactionTags).where(eq(transactionTags.transactionId, id));
    if (uniqueTagIds.length > 0) {
      await tx.insert(transactionTags).values(
        uniqueTagIds.map((tagId) => ({ transactionId: id, tagId }))
      );
    }
  });
}

// ─── Filtered transactions (Dashboard) ──────────────────────────────────────

export type TransactionFilters = {
  startDate?: Date;
  endDate?: Date;
  type?: "income" | "expense";
  search?: string;
  isRecurring?: boolean;
  tagIds?: number[];
  paymentMethods?: ("cash" | "upi" | "credit_card")[];
  categoryIds?: number[];
};

export async function getFilteredTransactions(
  filters: TransactionFilters = {}
): Promise<TransactionWithMeta[]> {
  const conditions = [];
  if (filters.startDate) conditions.push(gte(transactions.transactionDate, filters.startDate));
  if (filters.endDate)   conditions.push(lte(transactions.transactionDate, filters.endDate));
  if (filters.type)      conditions.push(eq(transactions.type, filters.type));
  if (filters.search) {
    conditions.push(
      or(
        like(transactions.name,  `%${filters.search}%`),
        like(transactions.notes, `%${filters.search}%`)
      )!
    );
  }
  if (filters.isRecurring !== undefined) {
    conditions.push(eq(transactions.isRecurring, filters.isRecurring));
  }
  if (filters.tagIds && filters.tagIds.length > 0) {
    conditions.push(
      inArray(
        transactions.id,
        db.select({ id: transactionTags.transactionId })
          .from(transactionTags)
          .where(inArray(transactionTags.tagId, filters.tagIds))
      )
    );
  }
  if (filters.paymentMethods && filters.paymentMethods.length > 0) {
    conditions.push(inArray(transactions.paymentMethod, filters.paymentMethods));
  }
  if (filters.categoryIds && filters.categoryIds.length > 0) {
    conditions.push(inArray(transactions.categoryId, filters.categoryIds));
  }

  const rows = await db
    .select({
      id: transactions.id,
      name: transactions.name,
      amount: transactions.amount,
      type: transactions.type,
      paymentMethod: transactions.paymentMethod,
      notes: transactions.notes,
      transactionDate: transactions.transactionDate,
      isRecurring: transactions.isRecurring,
      recurringFrequency: transactions.recurringFrequency,
      recurringNextDue: transactions.recurringNextDue,
      createdAt: transactions.createdAt,
      categoryId: categories.id,
      categoryName: categories.name,
      categoryColor: categories.color,
      categoryIcon: categories.icon,
    })
    .from(transactions)
    .innerJoin(categories, eq(transactions.categoryId, categories.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(transactions.transactionDate), desc(transactions.createdAt));

  if (rows.length === 0) return [];

  const txIds = rows.map((r) => r.id);
  const tagRows = await db
    .select({
      transactionId: transactionTags.transactionId,
      tagId: tags.id,
      tagName: tags.name,
    })
    .from(transactionTags)
    .innerJoin(tags, eq(transactionTags.tagId, tags.id))
    .where(inArray(transactionTags.transactionId, txIds));

  const tagMap = new Map<number, { ids: number[]; names: string[] }>();
  for (const row of tagRows) {
    if (!tagMap.has(row.transactionId))
      tagMap.set(row.transactionId, { ids: [], names: [] });
    tagMap.get(row.transactionId)!.ids.push(row.tagId);
    tagMap.get(row.transactionId)!.names.push(row.tagName);
  }

  return rows.map((r) => ({
    ...r,
    tagIds: tagMap.get(r.id)?.ids ?? [],
    tagNames: tagMap.get(r.id)?.names ?? [],
  }));
}

// ─── Chart queries ───────────────────────────────────────────────────────────

export type CategoryBreakdown = {
  categoryId:    number;
  categoryName:  string;
  categoryColor: string;
  categoryIcon:  string | null;
  total:         number;
};

export async function getCategoryBreakdown(
  startDate?: Date,
  endDate?:   Date
): Promise<CategoryBreakdown[]> {
  const conditions = [eq(transactions.type, "expense")];
  if (startDate) conditions.push(gte(transactions.transactionDate, startDate));
  if (endDate)   conditions.push(lte(transactions.transactionDate, endDate));

  const rows = await db
    .select({
      categoryId:    categories.id,
      categoryName:  categories.name,
      categoryColor: categories.color,
      categoryIcon:  categories.icon,
      total:         sql<number>`coalesce(sum(${transactions.amount}), 0)`,
    })
    .from(transactions)
    .innerJoin(categories, eq(transactions.categoryId, categories.id))
    .where(and(...conditions))
    .groupBy(categories.id)
    .orderBy(sql`sum(${transactions.amount}) desc`);

  return rows.map((r) => ({ ...r, total: Number(r.total) }));
}

export type RawBucket = {
  bucket:  string;
  income:  number;
  expense: number;
};

export async function getGroupedTotals(
  granularity: "hour" | "day" | "month",
  startDate?:  Date,
  endDate?:    Date
): Promise<RawBucket[]> {
  const fmt =
    granularity === "hour"  ? "%H"       :
    granularity === "day"   ? "%Y-%m-%d" :
                              "%Y-%m";

  const conditions = [];
  if (startDate) conditions.push(gte(transactions.transactionDate, startDate));
  if (endDate)   conditions.push(lte(transactions.transactionDate, endDate));

  const bucketExpr = () =>
    sql<string>`strftime(${sql.raw(`'${fmt}'`)}, ${transactions.transactionDate}, 'unixepoch', 'localtime')`;

  const rows = await db
    .select({
      bucket:  bucketExpr(),
      income:  sql<number>`coalesce(sum(case when ${transactions.type}='income'  then ${transactions.amount} else 0 end), 0)`,
      expense: sql<number>`coalesce(sum(case when ${transactions.type}='expense' then ${transactions.amount} else 0 end), 0)`,
    })
    .from(transactions)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .groupBy(bucketExpr())
    .orderBy(bucketExpr());

  return rows.map((r) => ({
    bucket:  r.bucket,
    income:  Number(r.income),
    expense: Number(r.expense),
  }));
}

// ─── Notification queries ────────────────────────────────────────────────────

export type NotificationWithTransaction = AppNotification & {
  transactionName: string;
  transactionAmount: number;
  transactionType: "income" | "expense";
  transactionCategoryId: number;
  transactionPaymentMethod: "cash" | "upi" | "credit_card";
  transactionNotes: string | null;
  transactionRecurringFrequency: RecurringFrequency | null;
  tagIds: number[];
  tagNames: string[];
};

export async function getDueRecurringTransactions(todayStr: string) {
  return db
    .select()
    .from(transactions)
    .where(
      and(
        eq(transactions.isRecurring, true),
        isNotNull(transactions.recurringNextDue),
        sql`${transactions.recurringNextDue} <= ${todayStr}`
      )
    );
}

export async function notificationExistsForDate(transactionId: number, dueDate: string) {
  const rows = await db
    .select({ id: appNotifications.id })
    .from(appNotifications)
    .where(
      and(
        eq(appNotifications.recurringTransactionId, transactionId),
        eq(appNotifications.dueDate, dueDate)
      )
    );
  return rows.length > 0;
}

export async function createAppNotification(data: {
  recurringTransactionId: number;
  title: string;
  body: string;
  dueDate: string;
}) {
  const result = await db.insert(appNotifications).values(data).returning();
  return result[0];
}

export async function getAppNotifications(): Promise<NotificationWithTransaction[]> {
  const rows = await db
    .select({
      id: appNotifications.id,
      recurringTransactionId: appNotifications.recurringTransactionId,
      title: appNotifications.title,
      body: appNotifications.body,
      dueDate: appNotifications.dueDate,
      isRead: appNotifications.isRead,
      createdAt: appNotifications.createdAt,
      transactionName: transactions.name,
      transactionAmount: transactions.amount,
      transactionType: transactions.type,
      transactionCategoryId: transactions.categoryId,
      transactionPaymentMethod: transactions.paymentMethod,
      transactionNotes: transactions.notes,
      transactionRecurringFrequency: transactions.recurringFrequency,
    })
    .from(appNotifications)
    .innerJoin(transactions, eq(appNotifications.recurringTransactionId, transactions.id))
    .orderBy(desc(appNotifications.createdAt));

  if (rows.length === 0) return [];

  const txIds = [...new Set(rows.map((r) => r.recurringTransactionId))];
  const tagRows = await db
    .select({
      transactionId: transactionTags.transactionId,
      tagId: tags.id,
      tagName: tags.name,
    })
    .from(transactionTags)
    .innerJoin(tags, eq(transactionTags.tagId, tags.id))
    .where(inArray(transactionTags.transactionId, txIds));

  const tagMap = new Map<number, { ids: number[]; names: string[] }>();
  for (const row of tagRows) {
    if (!tagMap.has(row.transactionId)) {
      tagMap.set(row.transactionId, { ids: [], names: [] });
    }
    tagMap.get(row.transactionId)!.ids.push(row.tagId);
    tagMap.get(row.transactionId)!.names.push(row.tagName);
  }

  return rows.map((r) => ({
    ...r,
    tagIds: tagMap.get(r.recurringTransactionId)?.ids ?? [],
    tagNames: tagMap.get(r.recurringTransactionId)?.names ?? [],
  }));
}

export async function markAllNotificationsRead() {
  await db.update(appNotifications).set({ isRead: true }).where(eq(appNotifications.isRead, false));
}

export async function deleteAppNotification(id: number) {
  await db.delete(appNotifications).where(eq(appNotifications.id, id));
}

export async function getUnreadNotificationCount(): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)` })
    .from(appNotifications)
    .where(eq(appNotifications.isRead, false));
  return Number(row.count);
}

export async function removeRecurringFromTransaction(id: number) {
  await db
    .update(transactions)
    .set({ isRecurring: false, recurringFrequency: null, recurringNextDue: null, updatedAt: new Date() })
    .where(eq(transactions.id, id));
}

export async function advanceRecurringNextDue(
  id: number,
  frequency: RecurringFrequency
): Promise<string | null> {
  const rows = await db
    .select({ nextDue: transactions.recurringNextDue })
    .from(transactions)
    .where(eq(transactions.id, id));
  if (rows.length === 0 || !rows[0].nextDue) return null;

  const nextDate = addFrequency(parseLocalDateStr(rows[0].nextDue), frequency);
  const next = toLocalDateStr(nextDate);
  await db.update(transactions).set({ recurringNextDue: next }).where(eq(transactions.id, id));
  return next;
}

export async function checkAndCreateDueNotifications() {
  const todayStr = toLocalDateStr(new Date());

  const due = await getDueRecurringTransactions(todayStr);

  for (const tx of due) {
    if (!tx.recurringNextDue) continue;
    const exists = await notificationExistsForDate(tx.id, tx.recurringNextDue);
    if (!exists) {
      const freqLabel = tx.recurringFrequency
        ? tx.recurringFrequency.charAt(0).toUpperCase() + tx.recurringFrequency.slice(1)
        : "Recurring";
      const amtStr = tx.amount.toLocaleString("en-IN", { maximumFractionDigits: 2 });
      await createAppNotification({
        recurringTransactionId: tx.id,
        title: `${freqLabel}: ${tx.name}`,
        body: `Your ${tx.recurringFrequency ?? "recurring"} transaction of ₹${amtStr} is due today.`,
        dueDate: tx.recurringNextDue,
      });
    }
  }
}

// ─── Summary stats (Dashboard cards) ────────────────────────────────────────

export type SummaryStats = {
  allTimeNet: number;
  periodIncome: number;
  periodExpense: number;
};

export async function getSummaryStats(
  startDate?: Date,
  endDate?: Date
): Promise<SummaryStats> {
  const [allTime] = await db
    .select({
      income:  sql<number>`coalesce(sum(case when ${transactions.type}='income'  then ${transactions.amount} else 0 end),0)`,
      expense: sql<number>`coalesce(sum(case when ${transactions.type}='expense' then ${transactions.amount} else 0 end),0)`,
    })
    .from(transactions);

  const periodConditions = [];
  if (startDate) periodConditions.push(gte(transactions.transactionDate, startDate));
  if (endDate)   periodConditions.push(lte(transactions.transactionDate, endDate));

  const [period] = await db
    .select({
      income:  sql<number>`coalesce(sum(case when ${transactions.type}='income'  then ${transactions.amount} else 0 end),0)`,
      expense: sql<number>`coalesce(sum(case when ${transactions.type}='expense' then ${transactions.amount} else 0 end),0)`,
    })
    .from(transactions)
    .where(periodConditions.length > 0 ? and(...periodConditions) : undefined);

  return {
    allTimeNet:    Number(allTime.income)  - Number(allTime.expense),
    periodIncome:  Number(period.income),
    periodExpense: Number(period.expense),
  };
}
