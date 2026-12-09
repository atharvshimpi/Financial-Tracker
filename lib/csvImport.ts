import { eq } from "drizzle-orm";
import { db } from "@/db";
import { tags, transactions, transactionTags, type NewTransaction } from "@/db/schema";
import { getCategories, getTags } from "@/db/queries";
import { cancelRecurringNotification, scheduleRecurringNotification } from "@/lib/notifications";
import type { RecurringFrequency } from "@/lib/dates";

const LEGACY_HEADERS = [
  "Date", "Name", "Type", "Amount", "Category",
  "Payment", "Tags", "Notes", "Recurring",
];

const FULL_HEADERS = [
  ...LEGACY_HEADERS,
  "Frequency", "NextDue",
];

const VALID_FREQUENCIES = new Set<RecurringFrequency>(["daily", "weekly", "monthly", "yearly"]);

export type ImportResult = {
  imported: number;
  skipped: { row: number; reason: string }[];
};

type ValidatedImportRow = {
  txData: Omit<NewTransaction, "id" | "createdAt" | "updatedAt">;
  tagNames: string[];
};

// Strip HTML/XML tags and leading CSV formula-injection characters
function sanitize(s: string): string {
  return s
    .trim()
    .replace(/<[^>]*>/g, "")      // remove any HTML/XML tags
    .replace(/^[=+\-@\t|]+/, "")  // strip leading formula injection chars
    .slice(0, 500);
}

// RFC-4180 CSV parser: strips UTF-8 BOM and supports quoted fields with escaped quotes and embedded newlines.
function parseCsvRecords(raw: string): string[][] {
  const input = raw.replace(/^\uFEFF/, "");
  const records: string[][] = [];
  let row: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === '"') {
      if (inQuotes && input[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      row.push(current);
      current = "";
    } else if ((ch === "\r" || ch === "\n") && !inQuotes) {
      if (ch === "\r" && input[i + 1] === "\n") i++;
      row.push(current);
      current = "";
      if (row.length > 1 || row[0].trim().length > 0) {
        records.push(row);
      }
      row = [];
    } else {
      current += ch;
    }
  }

  row.push(current);
  if (row.length > 1 || row[0].trim().length > 0) {
    records.push(row);
  }

  return records;
}

function extractAndValidateRecords(content: string): {
  rows: string[][];
  hasScheduleColumns: boolean;
} {
  const records = parseCsvRecords(content);
  if (records.length === 0) throw new Error("The file is empty.");
  if (records.length === 1) throw new Error("The file has no data rows.");

  const headers = records[0].map((h) => h.trim());
  const isLegacy =
    headers.length === LEGACY_HEADERS.length &&
    LEGACY_HEADERS.every((h, i) => h === headers[i]);
  const isFull =
    headers.length === FULL_HEADERS.length &&
    FULL_HEADERS.every((h, i) => h === headers[i]);

  if (!isLegacy && !isFull) {
    throw new Error(
      `Invalid CSV headers.\n\nExpected:\n${FULL_HEADERS.join(", ")}\n\nFound:\n${headers.join(", ")}`
    );
  }

  return { rows: records.slice(1), hasScheduleColumns: isFull };
}

function parseCsvDate(raw: string): Date | null {
  const trimmed = raw.trim();
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    const date = new Date(y, m - 1, d, 12, 0, 0);
    if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) {
      return null;
    }
    return date;
  }
  const parsed = new Date(trimmed);
  return isNaN(parsed.getTime()) ? null : parsed;
}

// Throws immediately if the file is empty or has wrong headers — call this before showing any dialog.
export function validateCsvHeaders(content: string): number {
  return extractAndValidateRecords(content).rows.length;
}

export async function importCsv(
  content: string,
  options: { replaceAll?: boolean } = {}
): Promise<ImportResult> {
  const { rows: dataRows, hasScheduleColumns } = extractAndValidateRecords(content);
  const expectedColCount = hasScheduleColumns ? FULL_HEADERS.length : LEGACY_HEADERS.length;

  const [categories, existingTags] = await Promise.all([getCategories(), getTags()]);

  const validRows: ValidatedImportRow[] = [];
  const skipped: { row: number; reason: string }[] = [];

  for (let i = 0; i < dataRows.length; i++) {
    const rowNum = i + 2;
    const fields = dataRows[i];

    if (fields.length !== expectedColCount) {
      skipped.push({ row: rowNum, reason: "wrong number of columns" });
      continue;
    }

    const [
      dateStr, rawName, rawType, amountStr,
      rawCategory, rawPayment, rawTags, rawNotes, rawRecurring,
      rawFrequency = "", rawNextDue = "",
    ] = fields;

    // Validate type
    const type = rawType.trim().toLowerCase();
    if (type !== "income" && type !== "expense") {
      skipped.push({ row: rowNum, reason: `invalid type "${rawType.trim()}"` });
      continue;
    }

    // Validate amount strictly
    const trimmedAmt = amountStr.trim();
    const amount = /^\d+(?:\.\d+)?$/.test(trimmedAmt) ? Number(trimmedAmt) : NaN;
    if (!Number.isFinite(amount) || amount <= 0) {
      skipped.push({ row: rowNum, reason: `invalid amount "${trimmedAmt}"` });
      continue;
    }

    // Validate date
    const transactionDate = parseCsvDate(dateStr);
    if (!transactionDate) {
      skipped.push({ row: rowNum, reason: `invalid date "${dateStr.trim()}"` });
      continue;
    }

    // Validate payment method
    const payment = rawPayment.trim().toLowerCase();
    if (payment !== "cash" && payment !== "upi" && payment !== "credit_card") {
      skipped.push({ row: rowNum, reason: `invalid payment "${rawPayment.trim()}"` });
      continue;
    }

    // Match category by name + type (case-insensitive)
    const categoryName = sanitize(rawCategory);
    const category = categories.find(
      (c) => c.name.toLowerCase() === categoryName.toLowerCase() && c.type === type
    );
    if (!category) {
      skipped.push({ row: rowNum, reason: `unknown category "${categoryName}" for ${type}` });
      continue;
    }

    // Sanitize name
    const name = sanitize(rawName);
    if (!name) {
      skipped.push({ row: rowNum, reason: "name is empty after sanitization" });
      continue;
    }

    // Deduplicate tags case-insensitively per row
    const tagNames: string[] = [];
    const seenTags = new Set<string>();
    if (rawTags.trim()) {
      for (const rawTag of rawTags.split(",")) {
        const tagName = sanitize(rawTag);
        if (!tagName) continue;
        const lower = tagName.toLowerCase();
        if (!seenTags.has(lower)) {
          seenTags.add(lower);
          tagNames.push(tagName);
        }
      }
    }

    const notes = sanitize(rawNotes) || null;
    const isRecurring = rawRecurring.trim().toLowerCase() === "yes";

    let recurringFrequency: RecurringFrequency | null = null;
    let recurringNextDue: string | null = null;
    if (hasScheduleColumns && isRecurring) {
      const freqCandidate = rawFrequency.trim().toLowerCase() as RecurringFrequency;
      if (freqCandidate && !VALID_FREQUENCIES.has(freqCandidate)) {
        skipped.push({ row: rowNum, reason: `invalid recurring frequency "${rawFrequency.trim()}"` });
        continue;
      }
      if (freqCandidate) recurringFrequency = freqCandidate;

      const nextDueCandidate = rawNextDue.trim();
      if (nextDueCandidate) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(nextDueCandidate) || !parseCsvDate(nextDueCandidate)) {
          skipped.push({ row: rowNum, reason: `invalid next due date "${nextDueCandidate}"` });
          continue;
        }
        recurringNextDue = nextDueCandidate;
      }
    }

    validRows.push({
      txData: {
        name,
        amount,
        type: type as "income" | "expense",
        categoryId: category.id,
        paymentMethod: payment as "cash" | "upi" | "credit_card",
        notes,
        transactionDate,
        isRecurring,
        recurringFrequency,
        recurringNextDue,
      },
      tagNames,
    });
  }

  if (options.replaceAll && validRows.length === 0) {
    throw new Error("No valid transactions found in the CSV file. Your existing data was not deleted.");
  }

  let oldRecurringIds: number[] = [];
  const scheduledNotifications: Array<{
    id: number;
    name: string;
    amount: number;
    frequency: RecurringFrequency;
    nextDue: string;
  }> = [];

  await db.transaction(async (tx) => {
    if (options.replaceAll) {
      const recurringRows = await tx
        .select({ id: transactions.id })
        .from(transactions)
        .where(eq(transactions.isRecurring, true));
      oldRecurringIds = recurringRows.map((r) => r.id);
      await tx.delete(transactions);
    }

    const tagMap = new Map<string, number>(
      existingTags.map((t) => [t.name.toLowerCase(), t.id])
    );

    for (const row of validRows) {
      const tagIds: number[] = [];
      for (const tagName of row.tagNames) {
        const key = tagName.toLowerCase();
        let tagId = tagMap.get(key);
        if (tagId === undefined) {
          const [created] = await tx
            .insert(tags)
            .values({ name: tagName, color: "#6b7280" })
            .returning();
          tagId = created.id;
          tagMap.set(key, tagId);
        }
        tagIds.push(tagId);
      }

      const [inserted] = await tx
        .insert(transactions)
        .values(row.txData)
        .returning();

      if (tagIds.length > 0) {
        await tx.insert(transactionTags).values(
          tagIds.map((tagId) => ({ transactionId: inserted.id, tagId }))
        );
      }

      if (inserted.isRecurring && inserted.recurringFrequency && inserted.recurringNextDue) {
        scheduledNotifications.push({
          id: inserted.id,
          name: inserted.name,
          amount: inserted.amount,
          frequency: inserted.recurringFrequency,
          nextDue: inserted.recurringNextDue,
        });
      }
    }
  });

  if (oldRecurringIds.length > 0) {
    await Promise.all(oldRecurringIds.map((id) => cancelRecurringNotification(id)));
  }

  if (scheduledNotifications.length > 0) {
    await Promise.all(
      scheduledNotifications.map((item) =>
        scheduleRecurringNotification(
          item.id,
          item.name,
          item.amount,
          item.frequency,
          item.nextDue
        )
      )
    );
  }

  return { imported: validRows.length, skipped };
}
