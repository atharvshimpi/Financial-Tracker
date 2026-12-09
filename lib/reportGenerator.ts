import { getFilteredTransactions } from "@/db/queries";

const MONTHS = [
  "January","February","March","April","May","June",
  "July","August","September","October","November","December",
];
const MONTHS_SHORT = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

export const REPORT_PERIODS = [
  { key: "this_month",    label: "This Month"    },
  { key: "last_month",    label: "Last Month"    },
  { key: "last_3_months", label: "Last 3 Months" },
  { key: "this_year",     label: "This Year"     },
  { key: "last_year",     label: "Last Year"     },
  { key: "all_time",      label: "All Time"      },
] as const;

export type ReportPeriodKey = typeof REPORT_PERIODS[number]["key"];

function getPeriodRange(key: ReportPeriodKey): { start?: Date; end?: Date; rangeLabel: string } {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  switch (key) {
    case "this_month":
      return { start: new Date(y, m, 1), rangeLabel: `${MONTHS[m]} ${y}` };
    case "last_month": {
      const lm = m === 0 ? 11 : m - 1;
      const ly = m === 0 ? y - 1 : y;
      return {
        start: new Date(ly, lm, 1),
        end:   new Date(ly, lm + 1, 0, 23, 59, 59),
        rangeLabel: `${MONTHS[lm]} ${ly}`,
      };
    }
    case "last_3_months": {
      const startMonth = ((m - 2) % 12 + 12) % 12;
      const startYear  = m < 2 ? y - 1 : y;
      const sameYear   = startYear === y;
      const label      = sameYear
        ? `${MONTHS_SHORT[startMonth]} – ${MONTHS_SHORT[m]} ${y}`
        : `${MONTHS_SHORT[startMonth]} ${startYear} – ${MONTHS_SHORT[m]} ${y}`;
      return { start: new Date(y, m - 2, 1), rangeLabel: label };
    }
    case "this_year":
      return { start: new Date(y, 0, 1), rangeLabel: m === 0 ? `Jan ${y}` : `Jan – ${MONTHS_SHORT[m]} ${y}` };
    case "last_year":
      return {
        start: new Date(y - 1, 0, 1),
        end:   new Date(y - 1, 11, 31, 23, 59, 59),
        rangeLabel: `Jan – Dec ${y - 1}`,
      };
    case "all_time":
      return { rangeLabel: "All Time" };
  }
}

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeColor(hex: string): string {
  return /^#[0-9a-fA-F]{3,8}$/.test(hex) ? hex : "#6b7280";
}

function fmtAmt(n: number): string {
  return "₹" + n.toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

function fmtTxDate(d: Date, includeYear: boolean): string {
  const date = new Date(d);
  const base = `${date.getDate()} ${MONTHS_SHORT[date.getMonth()]}`;
  return includeYear || date.getFullYear() !== new Date().getFullYear()
    ? `${base} '${String(date.getFullYear()).slice(2)}`
    : base;
}

const PAYMENT_MAP: Record<string, string> = { cash: "Cash", upi: "UPI", credit_card: "Card" };

export async function generateAndShareReport(periodKey: ReportPeriodKey): Promise<void> {
  let Print: typeof import("expo-print");
  let Sharing: typeof import("expo-sharing");
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    Print   = require("expo-print");
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    Sharing = require("expo-sharing");
  } catch {
    throw new Error("rebuild_required");
  }

  const { start, end, rangeLabel } = getPeriodRange(periodKey);

  const transactions = await getFilteredTransactions(
    { startDate: start, endDate: end },
    { includeTags: false }
  );

  let income = 0;
  let expense = 0;
  const catTotals = new Map<number, { categoryName: string; categoryColor: string; total: number }>();

  for (const t of transactions) {
    if (t.type === "income") {
      income += t.amount;
    } else {
      expense += t.amount;
      const existing = catTotals.get(t.categoryId);
      if (existing) {
        existing.total += t.amount;
      } else {
        catTotals.set(t.categoryId, {
          categoryName: t.categoryName,
          categoryColor: t.categoryColor,
          total: t.amount,
        });
      }
    }
  }

  const net = income - expense;
  const categories = [...catTotals.values()].sort((a, b) => b.total - a.total);
  const totalExp = expense;

  const generatedOn = new Date().toLocaleDateString("en-IN", {
    day: "numeric", month: "short", year: "numeric",
  });

  // ── Category rows ────────────────────────────────────────────────────────
  const catRows = categories.length > 0
    ? categories
        .map((c) => {
          const pct = totalExp > 0 ? Math.round(c.total / totalExp * 100) : 0;
          const color = safeColor(c.categoryColor);
          return `<tr>
            <td style="padding:8px 0;border-bottom:1px solid #f3f4f6;">
              <span style="display:inline-block;width:10px;height:10px;border-radius:50%;
                background:${color};margin-right:8px;vertical-align:middle;"></span>
              <span style="color:#374151;font-size:12px;">${esc(c.categoryName)}</span>
            </td>
            <td style="padding:8px 0;border-bottom:1px solid #f3f4f6;width:130px;">
              <div style="background:#f3f4f6;border-radius:3px;height:5px;overflow:hidden;">
                <div style="width:${pct}%;background:${color};height:5px;"></div>
              </div>
            </td>
            <td style="padding:8px 0 8px 8px;border-bottom:1px solid #f3f4f6;
              text-align:right;color:#9ca3af;font-size:11px;">${pct}%</td>
            <td style="padding:8px 0 8px 14px;border-bottom:1px solid #f3f4f6;
              text-align:right;font-weight:600;font-size:12px;color:#111827;">${fmtAmt(c.total)}</td>
          </tr>`;
        }).join("")
    : `<tr><td colspan="4" style="padding:16px 0;text-align:center;color:#9ca3af;font-size:12px;">
         No expense data for this period</td></tr>`;

  // ── Transaction rows (already ordered descending by SQL query) ────────────
  const includeYear = periodKey === "all_time" || periodKey === "last_3_months" || periodKey === "last_year";
  const txRows = transactions.map((t) => {
    const color = t.type === "income" ? "#16a34a" : "#ef4444";
    const sign  = t.type === "income" ? "+" : "−";
    return `<tr>
      <td style="padding:4px 0;border-bottom:1px solid #f9fafb;font-size:11px;
        color:#6b7280;white-space:nowrap;">${fmtTxDate(new Date(t.transactionDate), includeYear)}</td>
      <td style="padding:4px 8px;border-bottom:1px solid #f9fafb;font-size:11px;color:#111827;">
        ${esc(t.name)}</td>
      <td style="padding:4px 0;border-bottom:1px solid #f9fafb;font-size:11px;color:#6b7280;">
        ${esc(t.categoryName)}</td>
      <td style="padding:4px 0;border-bottom:1px solid #f9fafb;font-size:11px;
        color:#9ca3af;text-align:center;">${PAYMENT_MAP[t.paymentMethod] ?? t.paymentMethod}</td>
      <td style="padding:4px 0;border-bottom:1px solid #f9fafb;font-size:11px;font-weight:600;
        text-align:right;color:${color};white-space:nowrap;">${sign}${fmtAmt(t.amount)}</td>
    </tr>`;
  }).join("");

  const netColor = net >= 0 ? "#16a34a" : "#ef4444";
  const netSign  = net >= 0 ? "+" : "−";

  // ── Full HTML document ───────────────────────────────────────────────────
  const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<style>
* { margin:0; padding:0; box-sizing:border-box; }
body { font-family:Arial,sans-serif; color:#1f2937; background:#fff; }
@page { margin: 12mm 0 10mm; }
@page :first { margin-top: 0; }
</style>
</head>
<body>

<!-- Header -->
<div style="background:#15803d;padding:24px 32px;">
  <div style="font-size:22px;font-weight:700;color:#fff;letter-spacing:-0.3px;">Financial Tracker</div>
  <div style="font-size:13px;color:#bbf7d0;margin-top:4px;">${esc(rangeLabel)} Report</div>
</div>

<!-- Summary -->
<div style="padding:22px 32px 20px;">
  <div style="font-size:10px;font-weight:700;color:#9ca3af;text-transform:uppercase;
    letter-spacing:0.07em;margin-bottom:13px;">Summary</div>
  <table width="100%" cellspacing="0" cellpadding="0">
    <tr>
      <td width="50%" style="padding-right:7px;">
        <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:10px;padding:14px 16px;">
          <div style="font-size:10px;color:#6b7280;margin-bottom:5px;">INCOME</div>
          <div style="font-size:19px;font-weight:700;color:#16a34a;">${fmtAmt(income)}</div>
        </div>
      </td>
      <td width="50%" style="padding-left:7px;">
        <div style="background:#fff1f2;border:1px solid #fecdd3;border-radius:10px;padding:14px 16px;">
          <div style="font-size:10px;color:#6b7280;margin-bottom:5px;">EXPENSES</div>
          <div style="font-size:19px;font-weight:700;color:#ef4444;">${fmtAmt(expense)}</div>
        </div>
      </td>
    </tr>
    <tr><td colspan="2" style="padding-top:8px;"></td></tr>
    <tr>
      <td width="50%" style="padding-right:7px;">
        <div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:10px;padding:14px 16px;">
          <div style="font-size:10px;color:#6b7280;margin-bottom:5px;">NET BALANCE</div>
          <div style="font-size:19px;font-weight:700;color:${netColor};">
            ${netSign}${fmtAmt(Math.abs(net))}</div>
        </div>
      </td>
      <td width="50%" style="padding-left:7px;">
        <div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:10px;padding:14px 16px;">
          <div style="font-size:10px;color:#6b7280;margin-bottom:5px;">TRANSACTIONS</div>
          <div style="font-size:19px;font-weight:700;color:#111827;">${transactions.length}</div>
        </div>
      </td>
    </tr>
  </table>
</div>

<div style="height:1px;background:#e5e7eb;margin:0 32px;"></div>

<!-- Category Breakdown -->
<div style="padding:20px 32px;">
  <div style="font-size:10px;font-weight:700;color:#9ca3af;text-transform:uppercase;
    letter-spacing:0.07em;margin-bottom:13px;">Expense Breakdown by Category</div>
  <table width="100%" cellspacing="0" cellpadding="0">
    ${catRows}
  </table>
</div>

<div style="height:1px;background:#e5e7eb;margin:0 32px;"></div>

<!-- Transaction List -->
<div style="padding:20px 32px;">
  <div style="font-size:10px;font-weight:700;color:#9ca3af;text-transform:uppercase;
    letter-spacing:0.07em;margin-bottom:13px;">All Transactions (${transactions.length})</div>
  ${transactions.length > 0 ? `
  <table width="100%" cellspacing="0" cellpadding="0">
    <thead>
      <tr>
        <th style="font-size:10px;color:#9ca3af;font-weight:600;text-align:left;
          padding-bottom:8px;border-bottom:2px solid #e5e7eb;">DATE</th>
        <th style="font-size:10px;color:#9ca3af;font-weight:600;text-align:left;
          padding:0 8px 8px;border-bottom:2px solid #e5e7eb;">NAME</th>
        <th style="font-size:10px;color:#9ca3af;font-weight:600;text-align:left;
          padding-bottom:8px;border-bottom:2px solid #e5e7eb;">CATEGORY</th>
        <th style="font-size:10px;color:#9ca3af;font-weight:600;text-align:center;
          padding-bottom:8px;border-bottom:2px solid #e5e7eb;">PAY</th>
        <th style="font-size:10px;color:#9ca3af;font-weight:600;text-align:right;
          padding-bottom:8px;border-bottom:2px solid #e5e7eb;">AMOUNT</th>
      </tr>
    </thead>
    <tbody>${txRows}</tbody>
  </table>` : `<div style="text-align:center;padding:20px 0;color:#9ca3af;font-size:12px;">
    No transactions for this period</div>`}
</div>

<!-- Footer -->
<div style="padding:14px 32px;border-top:1px solid #e5e7eb;text-align:center;
  color:#9ca3af;font-size:10px;">
  Generated by Financial Tracker · ${generatedOn}
</div>

</body>
</html>`;

  const { uri } = await Print.printToFileAsync({ html, base64: false });

  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { moveAsync, deleteAsync, getInfoAsync } = require("expo-file-system/legacy") as any;
  const safeName = rangeLabel.replace(/[^a-zA-Z0-9]+/g, "_").replace(/^_|_$/g, "");
  const dir = uri.substring(0, uri.lastIndexOf("/") + 1);
  const namedUri = `${dir}Financial_Tracker_${safeName}_Report.pdf`;
  const existing = await getInfoAsync(namedUri);
  if (existing.exists) await deleteAsync(namedUri, { idempotent: true });
  await moveAsync({ from: uri, to: namedUri });

  await Sharing!.shareAsync(namedUri, {
    mimeType: "application/pdf",
    dialogTitle: `Financial Report — ${rangeLabel}`,
    UTI: "com.adobe.pdf",
  });
}
