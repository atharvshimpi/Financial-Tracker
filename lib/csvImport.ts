import { getCategories, getTags, insertTag, insertTransaction } from "@/db/queries";

const EXPECTED_HEADERS = [
  "Date", "Name", "Type", "Amount", "Category",
  "Payment", "Tags", "Notes", "Recurring",
];

export type ImportResult = {
  imported: number;
  skipped: { row: number; reason: string }[];
};

// Strip HTML/XML tags and leading CSV formula-injection characters
function sanitize(s: string): string {
  return s
    .trim()
    .replace(/<[^>]*>/g, "")      // remove any HTML/XML tags
    .replace(/^[=+\-@\t|]+/, "")  // strip leading formula injection chars
    .slice(0, 500);
}

function parseCsvLine(line: string): string[] {
  const fields: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      fields.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  fields.push(current);
  return fields;
}

// Throws immediately if the file is empty or has wrong headers — call this before showing any dialog.
export function validateCsvHeaders(content: string): number {
  const lines = content.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) throw new Error("The file is empty.");
  if (lines.length === 1) throw new Error("The file has no data rows.");

  const headers = parseCsvLine(lines[0]).map((h) => h.trim());
  if (
    headers.length !== EXPECTED_HEADERS.length ||
    !EXPECTED_HEADERS.every((h, i) => h === headers[i])
  ) {
    throw new Error(
      `Invalid CSV headers.\n\nExpected:\n${EXPECTED_HEADERS.join(", ")}\n\nFound:\n${headers.join(", ")}`
    );
  }

  return lines.length - 1; // number of data rows
}

export async function importCsv(content: string): Promise<ImportResult> {
  const lines = content.split(/\r?\n/).filter((l) => l.trim().length > 0);

  if (lines.length === 0) throw new Error("The file is empty.");
  if (lines.length === 1) throw new Error("The file has no data rows.");

  // Strict header check
  const headers = parseCsvLine(lines[0]).map((h) => h.trim());
  if (
    headers.length !== EXPECTED_HEADERS.length ||
    !EXPECTED_HEADERS.every((h, i) => h === headers[i])
  ) {
    throw new Error(
      `Invalid CSV headers.\n\nExpected:\n${EXPECTED_HEADERS.join(", ")}\n\nFound:\n${headers.join(", ")}`
    );
  }

  const [categories, existingTags] = await Promise.all([getCategories(), getTags()]);
  const tagCache = [...existingTags];

  const result: ImportResult = { imported: 0, skipped: [] };

  for (let i = 1; i < lines.length; i++) {
    const rowNum = i + 1;
    const fields = parseCsvLine(lines[i]);

    if (fields.length !== EXPECTED_HEADERS.length) {
      result.skipped.push({ row: rowNum, reason: "wrong number of columns" });
      continue;
    }

    const [
      dateStr, rawName, rawType, amountStr,
      rawCategory, rawPayment, rawTags, rawNotes, rawRecurring,
    ] = fields;

    // Validate type
    const type = rawType.trim().toLowerCase();
    if (type !== "income" && type !== "expense") {
      result.skipped.push({ row: rowNum, reason: `invalid type "${rawType.trim()}"` });
      continue;
    }

    // Validate amount
    const amount = parseFloat(amountStr.trim());
    if (!isFinite(amount) || amount <= 0) {
      result.skipped.push({ row: rowNum, reason: `invalid amount "${amountStr.trim()}"` });
      continue;
    }

    // Validate date
    const transactionDate = new Date(dateStr.trim());
    if (isNaN(transactionDate.getTime())) {
      result.skipped.push({ row: rowNum, reason: `invalid date "${dateStr.trim()}"` });
      continue;
    }

    // Validate payment method
    const payment = rawPayment.trim().toLowerCase();
    if (payment !== "cash" && payment !== "upi" && payment !== "credit_card") {
      result.skipped.push({ row: rowNum, reason: `invalid payment "${rawPayment.trim()}"` });
      continue;
    }

    // Match category by name + type (case-insensitive)
    const categoryName = sanitize(rawCategory);
    const category = categories.find(
      (c) => c.name.toLowerCase() === categoryName.toLowerCase() && c.type === type
    );
    if (!category) {
      result.skipped.push({ row: rowNum, reason: `unknown category "${categoryName}" for ${type}` });
      continue;
    }

    // Sanitize name
    const name = sanitize(rawName);
    if (!name) {
      result.skipped.push({ row: rowNum, reason: "name is empty after sanitization" });
      continue;
    }

    // Tags — create unknown ones automatically
    const tagIds: number[] = [];
    if (rawTags.trim()) {
      const tagNames = rawTags.split(",").map((t) => sanitize(t)).filter(Boolean);
      for (const tagName of tagNames) {
        let tag = tagCache.find((t) => t.name.toLowerCase() === tagName.toLowerCase());
        if (!tag) {
          tag = await insertTag({ name: tagName, color: "#6b7280" });
          tagCache.push(tag);
        }
        tagIds.push(tag.id);
      }
    }

    const notes = sanitize(rawNotes) || null;
    const isRecurring = rawRecurring.trim().toLowerCase() === "yes";

    await insertTransaction(
      {
        name,
        amount,
        type: type as "income" | "expense",
        categoryId: category.id,
        paymentMethod: payment as "cash" | "upi" | "credit_card",
        notes,
        transactionDate,
        isRecurring,
      },
      tagIds
    );

    result.imported++;
  }

  return result;
}
