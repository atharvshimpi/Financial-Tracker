import React, { useState, useCallback, useMemo, useEffect, useRef } from "react";
import {
  View, Text, TouchableOpacity, ScrollView, Pressable,
  ActivityIndicator, useWindowDimensions, Modal,
} from "react-native";
import { useColorScheme } from "nativewind";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { CategoryIcon } from "@/components/CategoryIcon";
import { BarChart, LineChart, PieChart } from "react-native-gifted-charts";
import { setPendingFilter } from "@/stores/pending-filter";
import { useCycleStore } from "@/stores/settings-store";
import { useNotificationsStore } from "@/stores/notifications-store";
import { NotificationsSheet } from "@/components/NotificationsSheet";
import { getPeriodBounds, parseLocalDateStr } from "@/lib/dates";
import {
  getSummaryStats, getCategoryBreakdown, getGroupedTotals,
  type SummaryStats, type CategoryBreakdown, type RawBucket,
} from "@/db/queries";

// ── Types & constants ─────────────────────────────────────────────────────────

type Period = "today" | "week" | "month" | "year" | "all" | "cycle";

const BASE_PERIODS: { key: Period; label: string }[] = [
  { key: "today", label: "Today"    },
  { key: "week",  label: "Week"     },
  { key: "month", label: "Month"    },
  { key: "year",  label: "Year"     },
  { key: "all",   label: "All Time" },
];

const MONTH_NAMES = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

const BAR_CONFIG: Record<Period, { spacing: number }> = {
  today: { spacing: 4  },
  week:  { spacing: 10 },
  month: { spacing: 4  },
  year:  { spacing: 6  },
  all:   { spacing: 6  },
  cycle: { spacing: 4  },
};

// ── Helpers ───────────────────────────────────────────────────────────────────

const MAX_DAILY_CYCLE_DAYS = 90;

function isLongCycle(cycleStart?: string | null, cycleEnd?: string | null): boolean {
  if (!cycleStart) return false;
  const start = parseLocalDateStr(cycleStart);
  const now = new Date();
  const end = cycleEnd ? parseLocalDateStr(cycleEnd) : now;
  const effectiveEnd = end > now ? now : end;
  const days = Math.floor((effectiveEnd.getTime() - start.getTime()) / 86_400_000) + 1;
  return days > MAX_DAILY_CYCLE_DAYS;
}

function granularityFor(
  period: Period,
  cycleStart?: string | null,
  cycleEnd?: string | null
): "hour" | "day" | "month" {
  if (period === "today") return "hour";
  if (period === "year" || period === "all") return "month";
  if (period === "cycle" && isLongCycle(cycleStart, cycleEnd)) return "month";
  return "day"; // week, month, short cycle
}

function fmt(n: number): string {
  const abs = Math.abs(n);
  let s: string;
  if (abs >= 100_000) s = `₹${(abs / 100_000).toFixed(1)}L`;
  else if (abs >= 1_000) s = `₹${(abs / 1_000).toFixed(1)}K`;
  else s = `₹${abs.toFixed(0)}`;
  return n < 0 ? `-${s}` : s;
}

function fmtFull(n: number): string {
  const sign = n < 0 ? "-" : "";
  return `${sign}₹${Math.abs(n).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

// ── Bucket generation ─────────────────────────────────────────────────────────

type Bucket = { key: string; label: string };

function getBuckets(period: Period, start?: Date, cycleEnd?: Date, cycleMonthly = false): Bucket[] {
  const now = new Date();

  if (period === "cycle") {
    if (!start) return [];
    const end = cycleEnd ?? now;
    const buckets: Bucket[] = [];

    if (cycleMonthly) {
      const d = new Date(start.getFullYear(), start.getMonth(), 1);
      const endMonth = new Date(end.getFullYear(), end.getMonth(), 1);
      let idx = 0;
      while (d <= endMonth) {
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, "0");
        const label = idx % 2 === 0 ? `${MONTH_NAMES[d.getMonth()]}'${String(y).slice(2)}` : "";
        buckets.push({ key: `${y}-${m}`, label });
        d.setMonth(d.getMonth() + 1);
        idx++;
      }
      return buckets;
    }

    const d = new Date(start);
    d.setHours(0, 0, 0, 0);
    let idx = 0;
    while (d <= end) {
      const y  = d.getFullYear();
      const m  = String(d.getMonth() + 1).padStart(2, "0");
      const dd = String(d.getDate()).padStart(2, "0");
      // Show label on first day, every 7th, and on month boundaries
      const isMonthBoundary = d.getDate() === 1 && idx > 0;
      const label = (idx % 7 === 0 || isMonthBoundary)
        ? `${MONTH_NAMES[d.getMonth()]} ${d.getDate()}`
        : "";
      buckets.push({ key: `${y}-${m}-${dd}`, label });
      d.setDate(d.getDate() + 1);
      idx++;
    }
    return buckets;
  }

  if (period === "today") {
    const currentHour = now.getHours();
    return Array.from({ length: currentHour + 1 }, (_, h) => ({
      key:   String(h).padStart(2, "0"),
      label: h % 6 === 0 ? `${h}h` : "",
    }));
  }

  if (period === "week") {
    const base = start ?? now;
    const dayOfWeek = now.getDay(); // 0=Sun
    const daysFromMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
    const DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    return Array.from({ length: daysFromMonday + 1 }, (_, i) => {
      const d  = new Date(base);
      d.setDate(d.getDate() + i);
      const y  = d.getFullYear();
      const m  = String(d.getMonth() + 1).padStart(2, "0");
      const dd = String(d.getDate()).padStart(2, "0");
      return { key: `${y}-${m}-${dd}`, label: DAY_LABELS[i] };
    });
  }

  if (period === "month") {
    const y  = now.getFullYear();
    const m  = now.getMonth() + 1;
    const mm = String(m).padStart(2, "0");
    const SHOW = new Set([1, 8, 15, 22, 29]);
    return Array.from({ length: now.getDate() }, (_, i) => {
      const day = i + 1;
      return {
        key:   `${y}-${mm}-${String(day).padStart(2, "0")}`,
        label: SHOW.has(day) ? String(day) : "",
      };
    });
  }

  if (period === "year") {
    const y = now.getFullYear();
    return Array.from({ length: now.getMonth() + 1 }, (_, i) => ({
      key:   `${y}-${String(i + 1).padStart(2, "0")}`,
      label: MONTH_NAMES[i],
    }));
  }

  return []; // "all" — no fixed buckets; use DB data directly
}

// ── Chart data builders ───────────────────────────────────────────────────────

function bucketDetailLabel(period: Period, key: string): string {
  if (period === "today") {
    const h = Number(key);
    const ampm = h < 12 ? "AM" : "PM";
    const h12  = h === 0 ? 12 : h > 12 ? h - 12 : h;
    return `${h12} ${ampm}`;
  }
  if (period === "week" || period === "month" || (period === "cycle" && key.length === 10)) {
    const [, mm, dd] = key.split("-");
    return `${MONTH_NAMES[Number(mm) - 1]} ${Number(dd)}`;
  }
  if (period === "cycle" && key.length === 7) {
    const [yr, mm] = key.split("-");
    return `${MONTH_NAMES[Number(mm) - 1]} '${yr.slice(2)}`;
  }
  if (period === "year") {
    const [, mm] = key.split("-");
    return MONTH_NAMES[Number(mm) - 1];
  }
  return key;
}

function toBarData(period: Period, buckets: Bucket[], raw: RawBucket[]) {
  if (period === "all") {
    return raw.map((r, i) => {
      const [yr, mm] = r.bucket.split("-");
      const month = MONTH_NAMES[Number(mm) - 1];
      const label = i % 2 === 0 ? `${month}'${yr.slice(2)}` : "";
      return { value: r.expense, label, detailLabel: `${month} '${yr.slice(2)}`, frontColor: "#ef4444" };
    });
  }
  const map = new Map(raw.map((r) => [r.bucket, r]));
  return buckets.map((b) => ({
    value:       map.get(b.key)?.expense ?? 0,
    label:       b.label,
    detailLabel: bucketDetailLabel(period, b.key),
    frontColor:  "#ef4444",
  }));
}

function toLineData(period: Period, buckets: Bucket[], raw: RawBucket[]) {
  if (period === "all") {
    return raw.map((r, i) => {
      const [yr, mm] = r.bucket.split("-");
      return {
        value: r.expense,
        label: i % 2 === 0 ? `${MONTH_NAMES[Number(mm) - 1]}'${yr.slice(2)}` : "",
      };
    });
  }
  const map = new Map(raw.map((r) => [r.bucket, r]));
  return buckets.map((b) => ({
    value: map.get(b.key)?.expense ?? 0,
    label: b.label,
  }));
}

function hexToHue(hex: string): number {
  if (!hex || hex.length < 7) return 0;
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  if (max === min) return 0;
  const d = max - min;
  let h: number;
  if      (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
  else if (max === g) h = ((b - r) / d + 2) / 6;
  else                h = ((r - g) / d + 4) / 6;
  return h * 360;
}

// Reorders items so no two adjacent entries share a similar hue.
// Sorts by hue then interleaves the first and second halves, placing
// each colour ~180° away from its neighbours (first↔second half pairs).
function separateAdjacentColors<T extends { categoryColor: string }>(items: T[]): T[] {
  if (items.length <= 2) return items;
  const byHue = [...items].sort((a, b) => hexToHue(a.categoryColor) - hexToHue(b.categoryColor));
  const half = Math.ceil(byHue.length / 2);
  const result: T[] = [];
  for (let i = 0; i < half; i++) {
    result.push(byHue[i]);
    if (i + half < byHue.length) result.push(byHue[i + half]);
  }
  return result;
}

function toDonutData(breakdown: CategoryBreakdown[]) {
  return breakdown
    .filter((c) => c.total > 0)
    .map((c) => ({ value: c.total, color: c.categoryColor }));
}

// ── Sub-components ────────────────────────────────────────────────────────────

function ChartCard({ title, headerRight, children }: { title: string; headerRight?: React.ReactNode; children: React.ReactNode }) {
  return (
    <View className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 p-4 gap-3">
      <View className="flex-row items-center justify-between">
        <Text className="text-gray-700 dark:text-gray-300 text-sm font-semibold">{title}</Text>
        {headerRight}
      </View>
      {children}
    </View>
  );
}

function EmptyChart() {
  return (
    <View className="h-32 items-center justify-center">
      <Text className="text-gray-400 dark:text-gray-500 text-sm">No data for this period</Text>
    </View>
  );
}

// ── Dashboard ─────────────────────────────────────────────────────────────────

export default function DashboardScreen() {
  const { width }  = useWindowDimensions();
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const insets = useSafeAreaInsets();
  const cycleStart = useCycleStore((s) => s.cycleStart);
  const cycleEnd = useCycleStore((s) => s.cycleEnd);
  const requestIdRef = useRef(0);
  const Y_AXIS_LABEL_WIDTH = 36; // gifted-charts y-axis column; excluded from `width` prop but adds to rendered view width
  const BAR_END_SPACING   = 8;  // space reserved after last bar so its x-axis label doesn't clip
const CAT_BAR_WIDTH   = 44;
const CAT_BAR_SPACING = 12;
  const chartWidth = width - 64 - Y_AXIS_LABEL_WIDTH; // 64px = outer px-4 (32) + card p-4 (32); y-axis adds on top

  const axisStyle = { color: isDark ? "#6b7280" : "#9ca3af", fontSize: 10 };

  const unreadCount        = useNotificationsStore((s) => s.unreadCount);
  const refreshUnreadCount = useNotificationsStore((s) => s.refreshUnreadCount);

  const [period,       setPeriod]       = useState<Period>("month");
  const [stats,        setStats]        = useState<SummaryStats | null>(null);
  const [categoryData, setCategoryData] = useState<CategoryBreakdown[]>([]);
  const [groupedData,  setGroupedData]  = useState<RawBucket[]>([]);
  const [loading,           setLoading]           = useState(true);
  const [expandedCard,      setExpandedCard]      = useState<"periodNet" | "income" | "expense" | null>(null);
  const [selectedCatIdx,    setSelectedCatIdx]    = useState<number | null>(null);
  const [pressedBarIdx,     setPressedBarIdx]     = useState<number | null>(null);
  const [chartViewType,     setChartViewType]     = useState<"bar" | "line">("bar");
  const [excludedCatIds,    setExcludedCatIds]    = useState<number[]>([]);
  const [showCatFilter,     setShowCatFilter]     = useState(false);
  const [showFullTotal,     setShowFullTotal]     = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [catViewType,        setCatViewType]        = useState<"donut" | "bar">("donut");
  const [catSortOrder,       setCatSortOrder]       = useState<"desc" | "asc">("desc");
  const [catBarSelectedCatId, setCatBarSelectedCatId] = useState<number | null>(null);

  // Refresh badge when dashboard gains focus
  useFocusEffect(useCallback(() => { refreshUnreadCount(); }, [refreshUnreadCount]));

  // If cycle is selected but cycleStart is cleared, fall back to month
  useEffect(() => {
    if (period === "cycle" && !cycleStart) setPeriod("month");
  }, [cycleStart, period]);

  useEffect(() => { setSelectedCatIdx(null); setCatBarSelectedCatId(null); }, [excludedCatIds]);

  // Dynamic periods — Cycle pill only when a start date is configured
  const periods = useMemo(() => {
    const list = [...BASE_PERIODS];
    if (cycleStart) {
      const monthIdx = list.findIndex(p => p.key === "month");
      list.splice(monthIdx + 1, 0, { key: "cycle" as Period, label: "Cycle" });
    }
    return list;
  }, [cycleStart]);

  const loadData = useCallback(async (p: Period) => {
    const reqId = ++requestIdRef.current;
    setLoading(true);
    try {
      const { startDate: start, endDate: end } = getPeriodBounds(p, cycleStart, cycleEnd);
      const gran = granularityFor(p, cycleStart, cycleEnd);
      const [s, cats, grouped] = await Promise.all([
        getSummaryStats(start, end),
        getCategoryBreakdown(start, end),
        getGroupedTotals(gran, start, end),
      ]);
      if (reqId === requestIdRef.current) {
        setStats(s);
        setCategoryData(cats);
        setGroupedData(grouped);
      }
    } catch (e) {
      console.error(e);
    } finally {
      if (reqId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, [cycleStart, cycleEnd]);

  useFocusEffect(useCallback(() => { loadData(period); }, [loadData, period]));

  function handlePeriod(p: Period) {
    if (p === period) return;
    setStats(null);
    setCategoryData([]);
    setGroupedData([]);
    setExpandedCard(null);
    setSelectedCatIdx(null);
    setCatBarSelectedCatId(null);
    setPressedBarIdx(null);
    setChartViewType("bar");
    setExcludedCatIds([]);
    setPeriod(p);
  }

  const buckets = useMemo(() => {
    const { startDate: start } = getPeriodBounds(period, cycleStart, cycleEnd);
    let cycleEffectiveEnd: Date | undefined;
    if (period === "cycle") {
      if (cycleEnd) {
        const d = parseLocalDateStr(cycleEnd);
        d.setHours(23, 59, 59, 999);
        cycleEffectiveEnd = d > new Date() ? new Date() : d;
      } else {
        cycleEffectiveEnd = new Date();
      }
    }
    return getBuckets(period, start, cycleEffectiveEnd, isLongCycle(cycleStart, cycleEnd));
  }, [period, cycleStart, cycleEnd]);
  const barData    = useMemo(() => toBarData(period, buckets, groupedData),    [period, buckets, groupedData]);
  const barDataWithPress = useMemo(() =>
    barData.map((item, i) => ({
      ...item,
      onPress: () => setPressedBarIdx(prev => prev === i ? null : i),
    })),
    [barData]
  );
  const lineData   = useMemo(() => toLineData(period, buckets, groupedData),   [period, buckets, groupedData]);

  const allCategoriesWithSpend = useMemo(() => categoryData.filter(c => c.total > 0), [categoryData]);
  const filteredCategories     = useMemo(
    () => separateAdjacentColors(allCategoriesWithSpend.filter(c => !excludedCatIds.includes(c.categoryId))),
    [allCategoriesWithSpend, excludedCatIds]
  );

  const donutData      = useMemo(() => toDonutData(filteredCategories), [filteredCategories]);
  const donutDataWithPress = useMemo(() => {
    const anySelected = selectedCatIdx !== null;
    return donutData.map((item, idx) => {
      const isSelected = selectedCatIdx === idx;
      return {
        ...item,
        // strokeWidth at component level sizes the SVG canvas; 0 here explicitly disables per-slice
        strokeWidth: isSelected ? 3 : 0,
        strokeColor: isSelected ? (isDark ? "#ffffff" : "#1f2937") : undefined,
        color: anySelected && !isSelected ? item.color + "70" : item.color,
        onPress: () => setSelectedCatIdx((prev) => (prev === idx ? null : idx)),
      };
    });
  }, [donutData, selectedCatIdx, isDark]);

  const periodLabel  = periods.find((p) => p.key === period)?.label ?? "";
  const periodNet    = stats ? stats.periodIncome - stats.periodExpense : 0;
  const savingsRate  = stats && stats.periodIncome > 0
    ? Math.round((periodNet / stats.periodIncome) * 100)
    : null;
  const totalExpense = useMemo(
    () => filteredCategories.reduce((s, c) => s + c.total, 0),
    [filteredCategories]
  );
  const sortedBarLegend = useMemo(
    () => [...filteredCategories].sort((a, b) => catSortOrder === "desc" ? b.total - a.total : a.total - b.total),
    [filteredCategories, catSortOrder]
  );
  const sortedDonutLegend = useMemo(
    () => filteredCategories.map((c, idx) => ({ ...c, idx })).sort((a, b) => b.total - a.total),
    [filteredCategories]
  );
  const hasBarData   = barData.some((d) => d.value > 0);
  const hasLineData  = lineData.some((d) => d.value > 0);

  // Donut chart — scale radius so it fits on sub-360px screens without overflowing the card
  const donutRadius      = Math.min(84, Math.floor((width - 64) / 3.5));
  const donutInnerRadius = Math.round(donutRadius * 0.619); // keeps the 84/52 hole ratio

  const { spacing } = BAR_CONFIG[period];
  const effectiveBarWidth = barData.length > 0
    ? Math.max(14, Math.floor((chartWidth - (barData.length - 1) * spacing - BAR_END_SPACING) / barData.length))
    : 14;

  // Natural width of the data area; may exceed chartWidth → triggers horizontal scroll
  const naturalDataWidth = barData.length > 0
    ? barData.length * effectiveBarWidth + (barData.length - 1) * spacing + BAR_END_SPACING
    : chartWidth;
  const barRenderWidth = Math.max(chartWidth, naturalDataWidth);

  const catBarData = useMemo(() => {
    const labelColor = isDark ? "#9ca3af" : "#6b7280";
    function catLabel(name: string) {
      const w = name.split(" ")[0];
      return w.length > 6 ? w.slice(0, 6) + "…" : w;
    }
    const sorted = [...filteredCategories]
      .sort((a, b) => catSortOrder === "desc" ? b.total - a.total : a.total - b.total);
    const top  = sorted.slice(0, 9);
    const rest = sorted.slice(9);
    const othersTotal = rest.reduce((s, c) => s + c.total, 0);
    const bars: { catId: number; value: number; label: string; frontColor: string; onPress: () => void; topLabelComponent: () => React.ReactElement }[] =
      top.map((c) => ({
        catId: c.categoryId,
        value: c.total,
        label: catLabel(c.categoryName),
        frontColor: c.categoryColor,
        onPress: () => setCatBarSelectedCatId((prev) => (prev === c.categoryId ? null : c.categoryId)),
        topLabelComponent: () => <Text style={{ fontSize: 9, color: labelColor, marginBottom: 2 }}>{fmt(c.total)}</Text>,
      }));
    if (othersTotal > 0) {
      bars.push({
        catId: -1,
        value: othersTotal,
        label: "Others",
        frontColor: "#6b7280",
        onPress: () => setCatBarSelectedCatId((prev) => (prev === -1 ? null : -1)),
        topLabelComponent: () => <Text style={{ fontSize: 9, color: labelColor, marginBottom: 2 }}>{fmt(othersTotal)}</Text>,
      });
    }
    return bars;
  }, [filteredCategories, catSortOrder, isDark]);

  const catBarDataFinal = useMemo(() => {
    if (catBarSelectedCatId === null) return catBarData;
    return catBarData.map((b) => ({
      ...b,
      frontColor: b.catId === catBarSelectedCatId ? b.frontColor : b.frontColor + "28",
    }));
  }, [catBarData, catBarSelectedCatId]);

  const catIdsInTopBars = useMemo(
    () => new Set(catBarData.filter((b) => b.catId !== -1).map((b) => b.catId)),
    [catBarData],
  );

  const catBarRenderWidth = Math.max(
    chartWidth,
    catBarData.length * (CAT_BAR_WIDTH + CAT_BAR_SPACING) + CAT_BAR_SPACING + CAT_BAR_WIDTH
  );

  const catBarMaxValue = useMemo(
    () => (catBarData.length > 0 ? Math.ceil(Math.max(...catBarData.map((b) => b.value)) * 1.2) : undefined),
    [catBarData]
  );

  const renderCenterLabel = useCallback(() => {
    const sel = selectedCatIdx !== null ? filteredCategories[selectedCatIdx] : null;
    if (sel) {
      const pct = (sel.total / totalExpense * 100).toFixed(1);
      return (
        <TouchableOpacity
          onPress={() => setShowFullTotal((v) => !v)}
          style={{ alignItems: "center" }}
          activeOpacity={0.7}
        >
          <Text style={{ color: sel.categoryColor, fontSize: Math.max(11, Math.round(donutInnerRadius * (showFullTotal ? 0.24 : 0.385))), fontWeight: "bold" }} numberOfLines={1} adjustsFontSizeToFit>
            {showFullTotal ? fmtFull(sel.total) : `${pct}%`}
          </Text>
          <Text style={{ color: "#9ca3af", fontSize: Math.max(9, Math.round(donutInnerRadius * 0.192)), textAlign: "center", maxWidth: Math.round(donutInnerRadius * 1.4) }} numberOfLines={2}>
            {sel.categoryName}
          </Text>
        </TouchableOpacity>
      );
    }
    return (
      <TouchableOpacity
        onPress={() => setShowFullTotal((v) => !v)}
        style={{ alignItems: "center" }}
        activeOpacity={0.7}
      >
        <Text style={{ color: isDark ? "#ffffff" : "#1f2937", fontSize: Math.max(10, Math.round(donutInnerRadius * (showFullTotal ? 0.22 : 0.308))), fontWeight: "bold" }} numberOfLines={1} adjustsFontSizeToFit>
          {showFullTotal ? fmtFull(totalExpense) : fmt(totalExpense)}
        </Text>
        <Text style={{ color: "#9ca3af", fontSize: Math.max(9, Math.round(donutInnerRadius * 0.212)) }}>spent</Text>
      </TouchableOpacity>
    );
  }, [selectedCatIdx, filteredCategories, totalExpense, donutInnerRadius, showFullTotal, isDark]);

  function navigateToHistory(categoryId: number) {
    setSelectedCatIdx(null);
    setPendingFilter({ categoryId, period });
    router.push("/(tabs)/transactions");
  }


  return (
    <SafeAreaView edges={["top"]} className="flex-1 bg-gray-50 dark:bg-gray-950">
      <ScrollView showsVerticalScrollIndicator={false}>
        <Pressable onPress={() => setSelectedCatIdx(null)}>

        {/* ── Header & summary cards ────────────────────────────────────── */}
        <View className="gap-4 px-4 pt-4 pb-2">
          <View className="flex-row items-center justify-between">
            <Text className="text-gray-900 dark:text-gray-100 text-2xl font-bold">Dashboard</Text>
            <View className="flex-row items-center gap-2">
              {loading && <ActivityIndicator size="small" color="#15803d" />}
              <TouchableOpacity
                onPress={() => setShowNotifications(true)}
                className="w-9 h-9 rounded-full bg-gray-100 dark:bg-gray-800 items-center justify-center"
                activeOpacity={0.7}
              >
                <Ionicons
                  name={unreadCount > 0 ? "notifications" : "notifications-outline"}
                  size={20}
                  color={unreadCount > 0 ? "#15803d" : (isDark ? "#9ca3af" : "#6b7280")}
                />
                {unreadCount > 0 && (
                  <View
                    className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-red-500 items-center justify-center"
                    style={{ minWidth: 16 }}
                  >
                    <Text className="text-white font-bold" style={{ fontSize: 9 }}>
                      {unreadCount > 9 ? "9+" : unreadCount}
                    </Text>
                  </View>
                )}
              </TouchableOpacity>
            </View>
          </View>

          {/* Period pills */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} className="-mx-4" contentContainerStyle={{ paddingHorizontal: 16 }}>
            <View className="flex-row gap-2">
              {periods.map((p) => (
                <TouchableOpacity
                  key={p.key}
                  onPress={() => handlePeriod(p.key)}
                  className={`px-4 py-2 rounded-full ${
                    period === p.key
                      ? "bg-brand-600"
                      : "bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700"
                  }`}
                >
                  <Text className={`text-sm font-semibold ${
                    period === p.key ? "text-white" : "text-gray-600 dark:text-gray-300"
                  }`}>
                    {p.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </ScrollView>

          {/* Row 1: Net Balance | Period Net */}
          <View className="flex-row gap-3">
            <View className="flex-1 bg-brand-600 rounded-2xl p-4">
              <Text className="text-brand-100 text-xs font-medium mb-1">Net Balance</Text>
              <Text className="text-white text-xl font-bold" numberOfLines={1}>
                {stats ? fmtFull(stats.allTimeNet) : "—"}
              </Text>
              <Text className="text-brand-200 text-xs mt-1">All time</Text>
            </View>
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => setExpandedCard(expandedCard === "periodNet" ? null : "periodNet")}
              className={`flex-1 rounded-2xl p-4 border ${
                periodNet >= 0
                  ? "bg-green-50 dark:bg-green-950 border-green-100 dark:border-green-900"
                  : "bg-red-50 dark:bg-red-950 border-red-100 dark:border-red-900"
              }`}
            >
              <Text className="text-gray-500 dark:text-gray-400 text-xs font-medium mb-1">{periodLabel} Net</Text>
              <Text
                className={`font-bold ${periodNet >= 0 ? "text-green-700 dark:text-green-400" : "text-red-600 dark:text-red-400"}`}
                numberOfLines={1}
                adjustsFontSizeToFit
                style={{ fontSize: 20 }}
              >
                {stats ? (expandedCard === "periodNet" ? fmtFull(periodNet) : fmt(periodNet)) : "—"}
              </Text>
              {savingsRate !== null && (
                <Text className="text-gray-400 dark:text-gray-500 text-xs mt-1">{savingsRate}% saved</Text>
              )}
            </TouchableOpacity>
          </View>

          {/* Row 2: Income | Expense */}
          <View className="flex-row gap-3">
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => setExpandedCard(expandedCard === "income" ? null : "income")}
              className="flex-1 bg-white dark:bg-gray-900 rounded-2xl p-4 border border-gray-100 dark:border-gray-800"
            >
              <Text className="text-green-600 text-xs font-medium mb-1">📈 Income</Text>
              <Text className="text-gray-900 dark:text-white font-bold" numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 18 }}>
                {stats ? (expandedCard === "income" ? fmtFull(stats.periodIncome) : fmt(stats.periodIncome)) : "—"}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => setExpandedCard(expandedCard === "expense" ? null : "expense")}
              className="flex-1 bg-white dark:bg-gray-900 rounded-2xl p-4 border border-gray-100 dark:border-gray-800"
            >
              <Text className="text-red-500 text-xs font-medium mb-1">📉 Expenses</Text>
              <Text className="text-gray-900 dark:text-white font-bold" numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 18 }}>
                {stats ? (expandedCard === "expense" ? fmtFull(stats.periodExpense) : fmt(stats.periodExpense)) : "—"}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* ── Charts ───────────────────────────────────────────────────── */}
        <View className="px-4 pt-2 pb-8 gap-3">

          {/* Chart 1: Spending by Category (Donut) */}
          <ChartCard
            title="Spending by Category"
            headerRight={
              allCategoriesWithSpend.length > 0 ? (
                <View className="flex-row items-center gap-1">
                  {catViewType === "bar" && (
                    <TouchableOpacity
                      onPress={() => setCatSortOrder((o) => o === "desc" ? "asc" : "desc")}
                      className="p-1 rounded-md"
                      activeOpacity={0.7}
                    >
                      <Ionicons
                        name={catSortOrder === "desc" ? "arrow-down-outline" : "arrow-up-outline"}
                        size={14}
                        color="#9ca3af"
                      />
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity
                    onPress={() => { setCatViewType("donut"); setCatBarSelectedCatId(null); }}
                    className={`p-1 rounded-md ${catViewType === "donut" ? "bg-brand-50 dark:bg-brand-900/20" : ""}`}
                    activeOpacity={0.7}
                  >
                    <Ionicons name="pie-chart-outline" size={14} color={catViewType === "donut" ? "#15803d" : "#9ca3af"} />
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => { setCatViewType("bar"); setSelectedCatIdx(null); }}
                    className={`p-1 rounded-md ${catViewType === "bar" ? "bg-brand-50 dark:bg-brand-900/20" : ""}`}
                    activeOpacity={0.7}
                  >
                    <Ionicons name="bar-chart-outline" size={14} color={catViewType === "bar" ? "#15803d" : "#9ca3af"} />
                  </TouchableOpacity>
                  <View className="w-px h-3.5 bg-gray-200 dark:bg-gray-700 mx-0.5" />
                  <TouchableOpacity
                    onPress={() => setShowCatFilter(true)}
                    activeOpacity={0.7}
                    className={`flex-row items-center gap-1 px-2 py-1 rounded-lg ${excludedCatIds.length > 0 ? "bg-brand-50 dark:bg-brand-900/20" : ""}`}
                  >
                    <Ionicons name="options-outline" size={14} color={excludedCatIds.length > 0 ? "#15803d" : "#9ca3af"} />
                    {excludedCatIds.length > 0 && (
                      <Text className="text-brand-600 dark:text-brand-400 text-xs font-medium">
                        {excludedCatIds.length} hidden
                      </Text>
                    )}
                  </TouchableOpacity>
                </View>
              ) : null
            }
          >
            {catViewType === "bar" ? (
              catBarData.length === 0 ? <EmptyChart /> : (
                <View>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                    <BarChart
                      data={catBarDataFinal}
                      width={catBarRenderWidth}
                      barWidth={CAT_BAR_WIDTH}
                      spacing={CAT_BAR_SPACING}
                      initialSpacing={CAT_BAR_SPACING}
                      endSpacing={CAT_BAR_SPACING}
                      yAxisLabelWidth={Y_AXIS_LABEL_WIDTH}
                      hideRules
                      xAxisThickness={0}
                      yAxisThickness={0}
                      yAxisTextStyle={axisStyle}
                      xAxisLabelTextStyle={{ ...axisStyle, textAlign: "center" }}
                      noOfSections={3}
                      formatYLabel={(v: string) => fmt(Number(v))}
                      maxValue={catBarMaxValue}
                    />
                  </ScrollView>
                  <View className="flex-row flex-wrap mt-3">
                    {sortedBarLegend.map((c) => {
                      const inOthers = !catIdsInTopBars.has(c.categoryId);
                      const targetCatId = inOthers ? -1 : c.categoryId;
                      const isSelected = catBarSelectedCatId === targetCatId;
                      const anySelected = catBarSelectedCatId !== null;
                      return (
                        <TouchableOpacity
                          key={c.categoryId}
                          activeOpacity={0.7}
                          onPress={() => setCatBarSelectedCatId((prev) => (prev === targetCatId ? null : targetCatId))}
                          onLongPress={() => navigateToHistory(c.categoryId)}
                          delayLongPress={400}
                          className="flex-row items-center gap-1.5 py-1 pr-3"
                          style={{ width: "50%" }}
                        >
                          <View
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: anySelected && !isSelected ? c.categoryColor + "28" : c.categoryColor }}
                          />
                          <Text
                            className={`text-xs flex-1 shrink ${isSelected ? "text-gray-900 dark:text-gray-100 font-semibold" : anySelected ? "text-gray-400 dark:text-gray-600" : "text-gray-500 dark:text-gray-500"}`}
                            numberOfLines={1}
                          >
                            {c.categoryName}
                          </Text>
                          <Text className={`text-xs shrink-0 ml-1 ${isSelected ? "text-gray-900 dark:text-gray-100 font-semibold" : anySelected ? "text-gray-400 dark:text-gray-600 font-medium" : "text-gray-300 dark:text-gray-300 font-medium"}`}>
                            {fmt(c.total)}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              )
            ) : (
            donutData.length === 0 ? <EmptyChart /> : (
              <View>
                <View className="items-center">
                  <PieChart
                    donut
                    strokeWidth={3}
                    strokeColor="transparent"
                    data={donutDataWithPress}
                    radius={donutRadius}
                    innerRadius={donutInnerRadius}
                    innerCircleColor={isDark ? "#111827" : "#ffffff"}
                    showText={false}
                    centerLabelComponent={renderCenterLabel}
                  />
                </View>
                <View className="flex-row flex-wrap mt-3">
                  {sortedDonutLegend.map(({ idx, ...c }) => {
                    const isSelected = selectedCatIdx === idx;
                    return (
                      <TouchableOpacity
                        key={c.categoryId}
                        activeOpacity={0.7}
                        onPress={() => setSelectedCatIdx((prev) => (prev === idx ? null : idx))}
                        onLongPress={() => navigateToHistory(c.categoryId)}
                        delayLongPress={400}
                        className="flex-row items-center gap-1.5 py-1 pr-3"
                        style={{ width: "50%" }}
                      >
                        <View className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: c.categoryColor }} />
                        <Text
                          className={`text-xs flex-1 shrink ${isSelected ? "text-gray-900 dark:text-gray-100 font-semibold" : "text-gray-500 dark:text-gray-500"}`}
                          numberOfLines={1}
                        >
                          {c.categoryName}
                        </Text>
                        <Text className={`text-xs shrink-0 ml-1 ${isSelected ? "text-gray-900 dark:text-gray-100 font-semibold" : "text-gray-300 dark:text-gray-300 font-medium"}`}>
                          {fmt(c.total)}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            )
            )}
          </ChartCard>

          {/* Chart 2 & 3: Spending over time — Bar or Line toggle */}
          <ChartCard
            title={period === "today" ? "Hourly Spend" : period === "cycle" ? "Cycle Spend" : "Spending Over Time"}
            headerRight={
              <View className="flex-row gap-1">
                <TouchableOpacity
                  onPress={() => setChartViewType("bar")}
                  className={`p-1 rounded-md ${chartViewType === "bar" ? "bg-red-100 dark:bg-red-950" : ""}`}
                >
                  <Ionicons name="bar-chart-outline" size={15} color={chartViewType === "bar" ? "#ef4444" : "#9ca3af"} />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setChartViewType("line")}
                  className={`p-1 rounded-md ${chartViewType === "line" ? "bg-red-100 dark:bg-red-950" : ""}`}
                >
                  <Ionicons name="trending-up-outline" size={15} color={chartViewType === "line" ? "#ef4444" : "#9ca3af"} />
                </TouchableOpacity>
              </View>
            }
          >
            {chartViewType === "bar" ? (
              !hasBarData ? <EmptyChart /> : (
                <>
                  <View className="flex-row items-center justify-between" style={{ minHeight: 20 }}>
                    {pressedBarIdx !== null && barDataWithPress[pressedBarIdx] ? (
                      <>
                        <Text className="text-gray-400 dark:text-gray-500 text-xs">
                          {barDataWithPress[pressedBarIdx].detailLabel}
                        </Text>
                        <Text className="text-gray-900 dark:text-white text-sm font-semibold">
                          ₹{Math.round(barDataWithPress[pressedBarIdx].value).toLocaleString("en-IN")}
                        </Text>
                      </>
                    ) : (
                      <Text className="text-gray-400 dark:text-gray-600 text-xs">Tap a bar for exact amount</Text>
                    )}
                  </View>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                    <BarChart
                      data={barDataWithPress}
                      width={barRenderWidth}
                      barWidth={effectiveBarWidth}
                      spacing={spacing}
                      initialSpacing={0}
                      endSpacing={BAR_END_SPACING}
                      yAxisLabelWidth={Y_AXIS_LABEL_WIDTH}
                      hideRules
                      xAxisThickness={0}
                      yAxisThickness={0}
                      yAxisTextStyle={axisStyle}
                      xAxisLabelTextStyle={axisStyle}
                      noOfSections={3}
                      formatYLabel={(v: string) => fmt(Number(v))}
                    />
                  </ScrollView>
                </>
              )
            ) : (
              !hasLineData ? <EmptyChart /> : (
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <LineChart
                    data={lineData}
                    width={barRenderWidth}
                    color1="#ef4444"
                    thickness={2}
                    hideDataPoints
                    initialSpacing={effectiveBarWidth / 2}
                    spacing={effectiveBarWidth + spacing}
                    yAxisLabelWidth={Y_AXIS_LABEL_WIDTH}
                    xAxisThickness={0}
                    yAxisThickness={0}
                    yAxisTextStyle={axisStyle}
                    xAxisLabelTextStyle={axisStyle}
                    noOfSections={3}
                    formatYLabel={(v: string) => fmt(Number(v))}
                    areaChart
                    startFillColor="#ef444440"
                    endFillColor="#ef444405"
                    startOpacity={0.4}
                    endOpacity={0.05}
                  />
                </ScrollView>
              )
            )}
          </ChartCard>

        </View>
        </Pressable>
      </ScrollView>

      {/* Notifications inbox */}
      <NotificationsSheet
        visible={showNotifications}
        onClose={() => setShowNotifications(false)}
      />

      {/* Category filter modal */}
      <Modal
        visible={showCatFilter}
        transparent
        animationType="slide"
        onRequestClose={() => setShowCatFilter(false)}
      >
        <View className="flex-1 justify-end bg-black/40">
          <TouchableOpacity className="flex-1" activeOpacity={1} onPress={() => setShowCatFilter(false)} />
          <View className="bg-white dark:bg-gray-900 rounded-t-3xl" style={{ maxHeight: "70%" }}>
            <View className="items-center pt-3 pb-1">
              <View className="w-10 h-1 rounded-full bg-gray-200 dark:bg-gray-700" />
            </View>
            <View className="flex-row items-center justify-between px-4 py-3 border-b border-gray-100 dark:border-gray-800">
              <Text className="text-gray-900 dark:text-gray-100 text-base font-semibold">Chart Categories</Text>
              <View className="flex-row items-center gap-4">
                {excludedCatIds.length > 0 && (
                  <TouchableOpacity onPress={() => setExcludedCatIds([])} hitSlop={8}>
                    <Text className="text-brand-600 text-sm font-medium">Show all</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity onPress={() => setShowCatFilter(false)} hitSlop={8}>
                  <Ionicons name="close" size={20} color="#9ca3af" />
                </TouchableOpacity>
              </View>
            </View>
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 16) }}
            >
              {allCategoriesWithSpend.map((cat) => {
                const visible = !excludedCatIds.includes(cat.categoryId);
                return (
                  <TouchableOpacity
                    key={cat.categoryId}
                    onPress={() =>
                      setExcludedCatIds((prev) =>
                        prev.includes(cat.categoryId)
                          ? prev.filter((i) => i !== cat.categoryId)
                          : [...prev, cat.categoryId]
                      )
                    }
                    activeOpacity={0.7}
                    className="flex-row items-center gap-3 px-4 py-3.5 border-b border-gray-100 dark:border-gray-800"
                  >
                    <View className={`w-5 h-5 rounded border-2 items-center justify-center ${visible ? "bg-brand-600 border-brand-600" : "border-gray-300 dark:border-gray-600"}`}>
                      {visible && <Ionicons name="checkmark" size={13} color="#ffffff" />}
                    </View>
                    <View className="w-8 h-8 rounded-full items-center justify-center" style={{ backgroundColor: cat.categoryColor + "22" }}>
                      <CategoryIcon icon={cat.categoryIcon} color={cat.categoryColor} size={16} />
                    </View>
                    <Text className={`flex-1 text-sm ${visible ? "text-gray-800 dark:text-gray-200" : "text-gray-400 dark:text-gray-500"}`}>
                      {cat.categoryName}
                    </Text>
                    <Text className="text-xs text-gray-400 dark:text-gray-500">{fmt(cat.total)}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>

    </SafeAreaView>
  );
}
