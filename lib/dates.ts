export type RecurringFrequency = "daily" | "weekly" | "monthly" | "yearly";

export type PeriodKey = "today" | "week" | "month" | "year" | "all" | "cycle";

export function toLocalDateStr(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function parseLocalDateStr(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function addFrequency(base: Date, frequency: RecurringFrequency): Date {
  const dy = base.getDate();
  const d = new Date(base.getFullYear(), base.getMonth(), dy);

  switch (frequency) {
    case "daily":
      d.setDate(d.getDate() + 1);
      break;
    case "weekly":
      d.setDate(d.getDate() + 7);
      break;
    case "monthly": {
      // Clamp to month-end to avoid JS overflow (e.g. Jan 31 + 1 month → Mar 3)
      const targetMonth = d.getMonth() + 1;
      d.setDate(1);
      d.setMonth(targetMonth);
      const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
      d.setDate(Math.min(dy, lastDay));
      break;
    }
    case "yearly": {
      // Same clamp for Feb 29 in non-leap years
      const targetYear = d.getFullYear() + 1;
      d.setDate(1);
      d.setFullYear(targetYear);
      const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
      d.setDate(Math.min(dy, lastDay));
      break;
    }
  }

  return d;
}

export function getPeriodBounds(
  period: PeriodKey,
  cycleStart?: string | null,
  cycleEnd?: string | null
): { startDate?: Date; endDate?: Date } {
  if (period === "all") return {};

  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  const d = now.getDate();
  const endOfToday = new Date(y, m, d, 23, 59, 59, 999);

  if (period === "cycle") {
    if (!cycleStart) return {};
    const startDate = parseLocalDateStr(cycleStart);
    if (cycleEnd) {
      const [ey, em, ed] = cycleEnd.split("-").map(Number);
      const endParsed = new Date(ey, em - 1, ed, 23, 59, 59, 999);
      return {
        startDate,
        endDate: new Date(Math.min(endParsed.getTime(), endOfToday.getTime())),
      };
    }
    return { startDate, endDate: endOfToday };
  }

  switch (period) {
    case "today":
      return { startDate: new Date(y, m, d, 0, 0, 0, 0), endDate: endOfToday };
    case "week": {
      const day = now.getDay();
      const diff = day === 0 ? -6 : 1 - day;
      return { startDate: new Date(y, m, d + diff, 0, 0, 0, 0), endDate: endOfToday };
    }
    case "month":
      return { startDate: new Date(y, m, 1, 0, 0, 0, 0), endDate: endOfToday };
    case "year":
      return { startDate: new Date(y, 0, 1, 0, 0, 0, 0), endDate: endOfToday };
  }
}
