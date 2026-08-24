import { useState, useCallback, useRef, useEffect, useMemo } from "react";
import {
  View, Text, FlatList, RefreshControl,
  TextInput, TouchableOpacity, Animated, Modal, ScrollView,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect } from "expo-router";
import { consumePendingFilter } from "@/stores/pending-filter";
import { useCycleStore } from "@/stores/settings-store";
import { Ionicons } from "@expo/vector-icons";

import {
  getFilteredTransactions, deleteTransaction, getTags, getCategories,
  type TransactionWithMeta,
} from "@/db/queries";
import { TransactionCard } from "@/components/TransactionCard";
import { CategoryIcon } from "@/components/CategoryIcon";

type TypeFilter  = "all" | "income" | "expense";
type DateRange   = "all" | "today" | "week" | "month" | "year" | "cycle";
type AggType     = "sum" | "count" | "avg" | "min" | "max";
type SortField   = "date" | "amount" | "name";
type SortDir     = "asc" | "desc";
type Tag      = Awaited<ReturnType<typeof getTags>>[number];
type Category = Awaited<ReturnType<typeof getCategories>>[number];

const SORT_OPTIONS: { field: SortField; label: string }[] = [
  { field: "date",   label: "Date"   },
  { field: "amount", label: "Amount" },
  { field: "name",   label: "Name"   },
];

const AGG_OPTIONS: { type: AggType; label: string; abbr: string }[] = [
  { type: "sum",   label: "Sum",     abbr: "SUM" },
  { type: "count", label: "Count",   abbr: "CNT" },
  { type: "avg",   label: "Average", abbr: "AVG" },
  { type: "min",   label: "Minimum", abbr: "MIN" },
  { type: "max",   label: "Maximum", abbr: "MAX" },
];

const BASE_DATE_RANGE_OPTIONS: { label: string; value: DateRange }[] = [
  { label: "All",   value: "all"   },
  { label: "Today", value: "today" },
  { label: "Week",  value: "week"  },
  { label: "Month", value: "month" },
  { label: "Year",  value: "year"  },
];

const PAYMENT_OPTIONS = [
  { label: "Cash", value: "cash"        },
  { label: "UPI",  value: "upi"         },
  { label: "Card", value: "credit_card" },
] as const;

function getDateBounds(range: DateRange, cycleStart?: string | null, cycleEnd?: string | null): { startDate?: Date; endDate?: Date } {
  if (range === "cycle") {
    if (!cycleStart) return {};
    const startDate = new Date(cycleStart + "T00:00:00");
    const now = new Date();
    const endDate = cycleEnd
      ? new Date(Math.min(new Date(cycleEnd + "T23:59:59").getTime(), now.getTime()))
      : new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    return { startDate, endDate };
  }
  if (range === "all") return {};
  const now = new Date();
  const endDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
  if (range === "today") {
    return { startDate: new Date(now.getFullYear(), now.getMonth(), now.getDate()), endDate };
  }
  if (range === "week") {
    const day = now.getDay();
    const diff = day === 0 ? -6 : 1 - day;
    return { startDate: new Date(now.getFullYear(), now.getMonth(), now.getDate() + diff), endDate };
  }
  if (range === "month") {
    return { startDate: new Date(now.getFullYear(), now.getMonth(), 1), endDate };
  }
  if (range === "year") {
    return { startDate: new Date(now.getFullYear(), 0, 1), endDate };
  }
  return {};
}


export default function TransactionsScreen() {
  const { cycleStart, cycleEnd } = useCycleStore();
  const [items, setItems] = useState<TransactionWithMeta[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const shimmerAnim = useRef(new Animated.Value(0.4)).current;
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [tagFilter, setTagFilter] = useState<number[]>([]);
  const [availableTags, setAvailableTags] = useState<Tag[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<number[]>([]);
  const [availableCategories, setAvailableCategories] = useState<Category[]>([]);
  const [showTagPanel, setShowTagPanel] = useState(false);
  const [showCategoryPicker, setShowCategoryPicker] = useState(false);
  const [dateRange, setDateRange] = useState<DateRange>("all");
  const [paymentFilter, setPaymentFilter] = useState<string[]>([]);
  const [aggType, setAggType] = useState<AggType>("sum");
  const [showAggPicker, setShowAggPicker] = useState(false);
  const [sortField, setSortField] = useState<SortField>("date");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const [showSortPicker, setShowSortPicker] = useState(false);
  const listRef = useRef<FlatList>(null);
  const insets = useSafeAreaInsets();

  const [debouncedSearch, setDebouncedSearch] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(shimmerAnim, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(shimmerAnim, { toValue: 0.4, duration: 700, useNativeDriver: true }),
      ])
    );
    if (loading) loop.start();
    else loop.stop();
    return () => loop.stop();
  }, [loading]);

  // Dynamic date range options — add Cycle only when a start date is configured
  const dateRangeOptions = useMemo(() => {
    const list = [...BASE_DATE_RANGE_OPTIONS];
    if (cycleStart) {
      const monthIdx = list.findIndex(o => o.value === "month");
      list.splice(monthIdx + 1, 0, { label: "Cycle", value: "cycle" as DateRange });
    }
    return list;
  }, [cycleStart]);

  const load = useCallback(async (
    q: string, t: TypeFilter, tags: number[], dateRng: DateRange, payments: string[], cats: number[]
  ) => {
    setLoading(true);
    try {
      const { startDate, endDate } = getDateBounds(dateRng, cycleStart, cycleEnd);
      const rows = await getFilteredTransactions({
        ...(t !== "all"         && { type: t }),
        ...(q.trim()            && { search: q.trim() }),
        ...(tags.length > 0     && { tagIds: tags }),
        ...(startDate           && { startDate }),
        ...(endDate             && { endDate }),
        ...(payments.length > 0 && { paymentMethods: payments }),
        ...(cats.length > 0     && { categoryIds: cats }),
      });
      setItems(rows);
    } finally {
      setLoading(false);
    }
  }, [cycleStart, cycleEnd]);

  useFocusEffect(
    useCallback(() => {
      listRef.current?.scrollToOffset({ offset: 0, animated: false });
    }, [])
  );

  useFocusEffect(
    useCallback(() => {
      const pf = consumePendingFilter();
      let activeCategoryFilter = categoryFilter;
      let activeDateRange      = dateRange;

      if (pf) {
        activeCategoryFilter = [pf.categoryId];
        setCategoryFilter(activeCategoryFilter);
        const validRanges: DateRange[] = ["all", "today", "week", "month", "year", "cycle"];
        if (validRanges.includes(pf.period as DateRange)) {
          activeDateRange = pf.period as DateRange;
          setDateRange(activeDateRange);
        }
      }

      load(debouncedSearch, typeFilter, tagFilter, activeDateRange, paymentFilter, activeCategoryFilter);
      getTags().then(setAvailableTags);
      getCategories().then(setAvailableCategories);
    }, [load, debouncedSearch, typeFilter, tagFilter, dateRange, paymentFilter, categoryFilter])
  );

  async function handleRefresh() {
    setRefreshing(true);
    await load(debouncedSearch, typeFilter, tagFilter, dateRange, paymentFilter, categoryFilter);
    setRefreshing(false);
  }

  async function handleDelete(id: number) {
    await deleteTransaction(id);
    setItems((prev) => prev.filter((t) => t.id !== id));
  }

  function handleTypeFilter(t: TypeFilter) {
    setTypeFilter(t);
    if (t !== "all") {
      setCategoryFilter((prev) =>
        prev.filter((id) => availableCategories.find((c) => c.id === id)?.type === t)
      );
    }
  }

  function handleTagFilter(id: number) {
    setTagFilter((prev) =>
      prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id]
    );
  }

  function removeTagFilter(id: number) {
    setTagFilter((prev) => prev.filter((t) => t !== id));
  }

  function handleDateRange(range: DateRange) {
    setDateRange(range);
  }

  function handlePaymentFilter(method: string) {
    setPaymentFilter((prev) =>
      prev.includes(method) ? prev.filter((m) => m !== method) : [...prev, method]
    );
  }

  // -1 is the sentinel meaning "none selected" — no real category has this ID
  function handleAllCatTap() {
    if (categoryFilter.length === 0) {
      setCategoryFilter([-1]); // all → none
    } else {
      setCategoryFilter([]);   // none/some → all
    }
  }

  function handleCatTap(id: number) {
    const allIds = (typeFilter === "all"
      ? availableCategories
      : availableCategories.filter((c) => c.type === typeFilter)
    ).map((c) => c.id);

    const noneSelected = categoryFilter.length === 1 && categoryFilter[0] === -1;
    if (noneSelected) {
      setCategoryFilter([id]);
    } else if (categoryFilter.length === 0) {
      setCategoryFilter(allIds.filter((i) => i !== id));
    } else if (categoryFilter.includes(id)) {
      const next = categoryFilter.filter((i) => i !== id);
      setCategoryFilter(next.length === 0 ? [-1] : next);
    } else {
      const next = [...categoryFilter, id];
      setCategoryFilter(next.length >= allIds.length ? [] : next);
    }
  }

  function clearCategoryFilter() {
    setCategoryFilter([]);
  }

  function clearAllFilters() {
    setDateRange("all");
    setPaymentFilter([]);
    setCategoryFilter([]);
    setTagFilter([]);
    setShowTagPanel(false);
  }

  const visibleCategories = typeFilter === "all"
    ? availableCategories
    : availableCategories.filter((c) => c.type === typeFilter);

  const noCatSelected = categoryFilter.length === 1 && categoryFilter[0] === -1;
  const allCatsSelected = categoryFilter.length === 0;
  const isCatChecked = (id: number) =>
    !noCatSelected && (categoryFilter.length === 0 || categoryFilter.includes(id));

  const activeFilterCount = (dateRange !== "all" ? 1 : 0) + paymentFilter.length + tagFilter.length + (categoryFilter.length > 0 ? 1 : 0);
  const isFiltered = search.trim().length > 0 || typeFilter !== "all" || activeFilterCount > 0;

  const subtitle = isFiltered
    ? `${items.length} result${items.length !== 1 ? "s" : ""}`
    : items.length > 0
    ? `${items.length} transaction${items.length !== 1 ? "s" : ""}`
    : null;

  function handleSort(field: SortField) {
    if (sortField === field) setSortDir((d) => d === "asc" ? "desc" : "asc");
    else { setSortField(field); setSortDir("desc"); }
    setShowSortPicker(false);
  }

  const sortedItems = [...items].sort((a, b) => {
    let cmp = 0;
    if (sortField === "date")   cmp = a.transactionDate.getTime() - b.transactionDate.getTime();
    if (sortField === "amount") cmp = a.amount - b.amount;
    if (sortField === "name")   cmp = a.name.localeCompare(b.name);
    return sortDir === "asc" ? cmp : -cmp;
  });

  const fmt = (n: number) => "₹" + n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const aggDisplay = (() => {
    if (items.length === 0) return null;
    if (aggType === "count") return items.length.toString();
    if (aggType === "avg")   return fmt(items.reduce((s, i) => s + i.amount, 0) / items.length);
    if (aggType === "min")   return fmt(Math.min(...items.map((i) => i.amount)));
    if (aggType === "max")   return fmt(Math.max(...items.map((i) => i.amount)));
    const net = items.reduce((s, i) => i.type === "income" ? s + i.amount : s - i.amount, 0);
    return (net >= 0 ? "+" : "-") + fmt(Math.abs(net));
  })();

  const aggLabel = AGG_OPTIONS.find((o) => o.type === aggType)!.label;

  return (
    <SafeAreaView edges={["top"]} className="flex-1 bg-gray-50 dark:bg-gray-950">
      {/* Header */}
      <View className="px-4 pt-4 pb-3 gap-3">
        <View>
          <Text className="text-gray-900 dark:text-gray-100 text-2xl font-bold">History</Text>
          <View className="h-5 mt-0.5 justify-center">
            {loading ? (
              <Animated.View
                style={{ opacity: shimmerAnim }}
                className="h-3 w-24 bg-gray-200 dark:bg-gray-700 rounded-full"
              />
            ) : subtitle ? (
              <Text className="text-gray-400 dark:text-gray-500 text-sm">{subtitle}</Text>
            ) : null}
          </View>
        </View>

        {/* Search bar + filter button */}
        <View className="flex-row items-center gap-2">
          <View className="flex-1 flex-row items-center bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-2xl px-4 h-11 gap-2">
            <Ionicons name="search-outline" size={16} color="#9ca3af" />
            <TextInput
              className="flex-1 text-gray-900 dark:text-gray-100 text-sm"
              placeholder="Search name, notes…"
              placeholderTextColor="#9ca3af"
              value={search}
              onChangeText={setSearch}
              returnKeyType="search"
              autoCorrect={false}
            />
            {search.length > 0 && (
              <TouchableOpacity onPress={() => setSearch("")} hitSlop={8}>
                <Ionicons name="close-circle" size={16} color="#9ca3af" />
              </TouchableOpacity>
            )}
          </View>

          {/* Sort button */}
          <TouchableOpacity
            onPress={() => setShowSortPicker(true)}
            activeOpacity={0.7}
            className="w-11 h-11 rounded-2xl items-center justify-center border bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-700"
          >
            <Ionicons
              name={sortDir === "asc" ? "arrow-up-outline" : "arrow-down-outline"}
              size={18}
              color="#9ca3af"
            />
          </TouchableOpacity>

          {/* Aggregation type button */}
          <TouchableOpacity
            onPress={() => setShowAggPicker(true)}
            activeOpacity={0.7}
            className="w-11 h-11 rounded-2xl items-center justify-center bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700"
          >
            <Text className="text-gray-500 dark:text-gray-400" style={{ fontSize: 18, lineHeight: 22 }}>Σ</Text>
          </TouchableOpacity>

          {/* Filter button */}
          <View className="relative">
            <TouchableOpacity
              onPress={() => setShowTagPanel((v) => !v)}
              activeOpacity={0.7}
              className={`w-11 h-11 rounded-2xl items-center justify-center border ${
                activeFilterCount > 0 || showTagPanel
                  ? "bg-brand-600 border-brand-600"
                  : "bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-700"
              }`}
            >
              <Ionicons
                name="options-outline"
                size={18}
                color={activeFilterCount > 0 || showTagPanel ? "#ffffff" : "#9ca3af"}
              />
            </TouchableOpacity>
            {activeFilterCount > 0 && (
              <View className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-red-500 items-center justify-center">
                <Text className="text-white font-bold" style={{ fontSize: 9 }}>{activeFilterCount}</Text>
              </View>
            )}
          </View>
        </View>

        {/* Filter modal */}
        <Modal
          visible={showTagPanel}
          transparent
          animationType="slide"
          onRequestClose={() => setShowTagPanel(false)}
        >
          <View className="flex-1 justify-end bg-black/40">
            <TouchableOpacity className="flex-1" activeOpacity={1} onPress={() => setShowTagPanel(false)} />
            <View className="bg-white dark:bg-gray-900 rounded-t-3xl" style={{ maxHeight: "80%" }}>

              {/* Handle bar */}
              <View className="items-center pt-3 pb-1">
                <View className="w-10 h-1 rounded-full bg-gray-200 dark:bg-gray-700" />
              </View>

              {/* Header */}
              <View className="flex-row items-center justify-between px-4 py-3">
                <Text className="text-gray-900 dark:text-gray-100 text-base font-semibold">Filters</Text>
                <View className="flex-row items-center gap-4">
                  {activeFilterCount > 0 && (
                    <TouchableOpacity onPress={clearAllFilters} hitSlop={8}>
                      <Text className="text-brand-600 text-sm font-medium" style={{ lineHeight: 20 }}>Clear all</Text>
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity onPress={() => setShowTagPanel(false)} hitSlop={8}>
                    <Ionicons name="close" size={20} color="#9ca3af" />
                  </TouchableOpacity>
                </View>
              </View>

              <ScrollView
                className="px-4"
                contentContainerStyle={{ gap: 20, paddingBottom: Math.max(insets.bottom, 24) + 16 }}
                showsVerticalScrollIndicator={false}
              >
                {/* Date range */}
                <View className="gap-2">
                  <Text className="text-gray-500 dark:text-gray-400 text-xs font-semibold uppercase tracking-wide">Date range</Text>
                  <View className="flex-row flex-wrap gap-2">
                    {dateRangeOptions.map(({ label, value }) => (
                      <TouchableOpacity
                        key={value}
                        onPress={() => handleDateRange(value)}
                        activeOpacity={0.7}
                        className={`px-3 py-1.5 rounded-full ${
                          dateRange === value ? "bg-brand-600" : "bg-gray-100 dark:bg-gray-800"
                        }`}
                      >
                        <Text className={`text-xs font-medium ${
                          dateRange === value ? "text-white" : "text-gray-600 dark:text-gray-400"
                        }`}>{label}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>

                {/* Payment method */}
                <View className="gap-2">
                  <Text className="text-gray-500 dark:text-gray-400 text-xs font-semibold uppercase tracking-wide">Payment method</Text>
                  <View className="flex-row gap-2">
                    {PAYMENT_OPTIONS.map(({ label, value }) => {
                      const active = paymentFilter.includes(value);
                      return (
                        <TouchableOpacity
                          key={value}
                          onPress={() => handlePaymentFilter(value)}
                          activeOpacity={0.7}
                          className={`flex-row items-center gap-1.5 px-3 py-1.5 rounded-full ${
                            active ? "bg-brand-600" : "bg-gray-100 dark:bg-gray-800"
                          }`}
                        >
                          <Text className={`text-xs font-medium ${
                            active ? "text-white" : "text-gray-600 dark:text-gray-400"
                          }`}>{label}</Text>
                          {active && <Ionicons name="close" size={11} color="#ffffffcc" />}
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>

                {/* Category */}
                <View className="gap-2">
                  <Text className="text-gray-500 dark:text-gray-400 text-xs font-semibold uppercase tracking-wide">Category</Text>
                  <TouchableOpacity
                    onPress={() => setShowCategoryPicker(true)}
                    activeOpacity={0.7}
                    className="flex-row items-center justify-between bg-gray-100 dark:bg-gray-800 rounded-2xl px-4 py-3"
                  >
                    <Text className={`text-sm font-medium ${allCatsSelected ? "text-gray-400 dark:text-gray-500" : "text-brand-600 dark:text-brand-400"}`}>
                      {allCatsSelected
                        ? "All categories"
                        : noCatSelected
                        ? `0 of ${visibleCategories.length} selected`
                        : `${categoryFilter.length} of ${visibleCategories.length} selected`}
                    </Text>
                    <View className="flex-row items-center gap-2">
                      {!allCatsSelected && (
                        <TouchableOpacity onPress={clearCategoryFilter} hitSlop={8}>
                          <Ionicons name="close-circle" size={16} color="#9ca3af" />
                        </TouchableOpacity>
                      )}
                      <Ionicons name="chevron-forward" size={14} color="#9ca3af" />
                    </View>
                  </TouchableOpacity>
                </View>

                {/* Tags */}
                <View className="gap-2">
                  <Text className="text-gray-500 dark:text-gray-400 text-xs font-semibold uppercase tracking-wide">Tags</Text>
                  {availableTags.length === 0 ? (
                    <Text className="text-gray-400 dark:text-gray-500 text-xs">
                      No tags yet — create tags in Settings to filter by them.
                    </Text>
                  ) : (
                    <View className="flex-row flex-wrap gap-2">
                      {availableTags.map((tag) => {
                        const active = tagFilter.includes(tag.id);
                        return (
                          <TouchableOpacity
                            key={tag.id}
                            onPress={() => handleTagFilter(tag.id)}
                            activeOpacity={0.7}
                            className={`flex-row items-center gap-1.5 px-3 py-1.5 rounded-full ${
                              active ? "bg-brand-600" : "bg-gray-100 dark:bg-gray-800"
                            }`}
                          >
                            <View className="w-2 h-2 rounded-full" style={{ backgroundColor: active ? "#ffffff99" : tag.color }} />
                            <Text className={`text-xs font-medium ${
                              active ? "text-white" : "text-gray-600 dark:text-gray-400"
                            }`}>{tag.name}</Text>
                            {active && <Ionicons name="close" size={11} color="#ffffffcc" />}
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  )}
                </View>
              </ScrollView>

            </View>
          </View>
        </Modal>

        {/* Category picker modal */}
        <Modal
          visible={showCategoryPicker}
          transparent
          animationType="slide"
          onRequestClose={() => setShowCategoryPicker(false)}
        >
          <View className="flex-1 justify-end bg-black/40">
            <TouchableOpacity className="flex-1" activeOpacity={1} onPress={() => setShowCategoryPicker(false)} />
            <View className="bg-white dark:bg-gray-900 rounded-t-3xl" style={{ maxHeight: "75%" }}>
              <View className="items-center pt-3 pb-1">
                <View className="w-10 h-1 rounded-full bg-gray-200 dark:bg-gray-700" />
              </View>
              <View className="flex-row items-center justify-between px-4 py-3 border-b border-gray-100 dark:border-gray-800">
                <Text className="text-gray-900 dark:text-gray-100 text-base font-semibold">Categories</Text>
                <View className="flex-row items-center gap-4">
                  {!allCatsSelected && (
                    <TouchableOpacity onPress={clearCategoryFilter} hitSlop={8}>
                      <Text className="text-brand-600 text-sm font-medium">Select all</Text>
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity onPress={() => setShowCategoryPicker(false)} hitSlop={8}>
                    <Ionicons name="close" size={20} color="#9ca3af" />
                  </TouchableOpacity>
                </View>
              </View>

              <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 16) }}>
                {/* All row */}
                <TouchableOpacity
                  onPress={handleAllCatTap}
                  activeOpacity={0.7}
                  className="flex-row items-center gap-3 px-4 py-3.5 border-b border-gray-100 dark:border-gray-800"
                >
                  <View className={`w-5 h-5 rounded border-2 items-center justify-center ${allCatsSelected ? "bg-brand-600 border-brand-600" : "border-gray-300 dark:border-gray-600"}`}>
                    {allCatsSelected && <Ionicons name="checkmark" size={13} color="#ffffff" />}
                  </View>
                  <Text className="flex-1 text-sm font-semibold text-gray-800 dark:text-gray-200">All categories</Text>
                </TouchableOpacity>

                {/* Individual categories */}
                {visibleCategories.map((cat) => {
                  const checked = isCatChecked(cat.id);
                  return (
                    <TouchableOpacity
                      key={cat.id}
                      onPress={() => handleCatTap(cat.id)}
                      activeOpacity={0.7}
                      className="flex-row items-center gap-3 px-4 py-3 border-b border-gray-100 dark:border-gray-800"
                    >
                      <View className={`w-5 h-5 rounded border-2 items-center justify-center ${checked ? "bg-brand-600 border-brand-600" : "border-gray-300 dark:border-gray-600"}`}>
                        {checked && <Ionicons name="checkmark" size={13} color="#ffffff" />}
                      </View>
                      <View className="w-8 h-8 rounded-full items-center justify-center" style={{ backgroundColor: cat.color + "22" }}>
                        <CategoryIcon icon={cat.icon} color={cat.color} size={16} />
                      </View>
                      <Text className={`flex-1 text-sm ${checked ? "text-gray-800 dark:text-gray-200" : "text-gray-400 dark:text-gray-500"}`}>
                        {cat.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          </View>
        </Modal>

        {/* Aggregation picker modal */}
        <Modal
          visible={showAggPicker}
          transparent
          animationType="fade"
          onRequestClose={() => setShowAggPicker(false)}
        >
          <TouchableOpacity
            className="flex-1 bg-black/40"
            activeOpacity={1}
            onPress={() => setShowAggPicker(false)}
          />
          <View className="bg-white dark:bg-gray-900 rounded-t-3xl">
            <View className="items-center pt-3 pb-1">
              <View className="w-10 h-1 rounded-full bg-gray-200 dark:bg-gray-700" />
            </View>
            <View className="flex-row items-center justify-between px-4 py-3">
              <Text className="text-gray-900 dark:text-gray-100 text-base font-semibold">Aggregation</Text>
              <TouchableOpacity onPress={() => setShowAggPicker(false)} hitSlop={8}>
                <Ionicons name="close" size={20} color="#9ca3af" />
              </TouchableOpacity>
            </View>
            {AGG_OPTIONS.map((opt) => (
              <TouchableOpacity
                key={opt.type}
                onPress={() => { setAggType(opt.type); setShowAggPicker(false); }}
                activeOpacity={0.7}
                className={`flex-row items-center px-4 py-4 ${aggType === opt.type ? "bg-brand-50 dark:bg-brand-900/20" : ""}`}
              >
                <Text className={`flex-1 text-sm font-medium ${aggType === opt.type ? "text-brand-700 dark:text-brand-300" : "text-gray-700 dark:text-gray-300"}`}>
                  {opt.label}
                </Text>
                {aggType === opt.type && <Ionicons name="checkmark" size={16} color="#15803d" />}
              </TouchableOpacity>
            ))}
            <View style={{ height: Math.max(insets.bottom, 16) }} />
          </View>
        </Modal>

        {/* Sort picker modal */}
        <Modal
          visible={showSortPicker}
          transparent
          animationType="fade"
          onRequestClose={() => setShowSortPicker(false)}
        >
          <TouchableOpacity
            className="flex-1 bg-black/40"
            activeOpacity={1}
            onPress={() => setShowSortPicker(false)}
          />
          <View className="bg-white dark:bg-gray-900 rounded-t-3xl">
            <View className="items-center pt-3 pb-1">
              <View className="w-10 h-1 rounded-full bg-gray-200 dark:bg-gray-700" />
            </View>
            <View className="flex-row items-center justify-between px-4 py-3">
              <Text className="text-gray-900 dark:text-gray-100 text-base font-semibold">Sort by</Text>
              <TouchableOpacity onPress={() => setShowSortPicker(false)} hitSlop={8}>
                <Ionicons name="close" size={20} color="#9ca3af" />
              </TouchableOpacity>
            </View>
            {SORT_OPTIONS.map(({ field, label }) => (
              <TouchableOpacity
                key={field}
                onPress={() => handleSort(field)}
                activeOpacity={0.7}
                className={`flex-row items-center px-4 py-4 ${sortField === field ? "bg-brand-50 dark:bg-brand-900/20" : ""}`}
              >
                <Text className={`flex-1 text-sm font-medium ${sortField === field ? "text-brand-700 dark:text-brand-300" : "text-gray-700 dark:text-gray-300"}`}>
                  {label}
                </Text>
                {sortField === field && (
                  <Ionicons
                    name={sortDir === "asc" ? "arrow-up" : "arrow-down"}
                    size={16}
                    color="#15803d"
                  />
                )}
              </TouchableOpacity>
            ))}
            <View style={{ height: Math.max(insets.bottom, 16) }} />
          </View>
        </Modal>

        {/* Active filter chips — visible when panel is closed */}
        {(categoryFilter.length > 0 || tagFilter.length > 0) && !showTagPanel && (
          <View className="flex-row flex-wrap gap-2">
            {(categoryFilter.length > 0) && (
              <TouchableOpacity
                onPress={() => setShowTagPanel(true)}
                activeOpacity={0.7}
                className="flex-row items-center gap-1.5 bg-brand-50 dark:bg-brand-900/20 border border-brand-200 dark:border-brand-800 rounded-full px-2.5 py-1"
              >
                <Ionicons name="grid-outline" size={11} color="#15803d" />
                <Text className="text-brand-700 dark:text-brand-400 text-xs font-medium">
                  {noCatSelected
                    ? "No categories"
                    : categoryFilter.length === 1
                    ? (availableCategories.find((c) => c.id === categoryFilter[0])?.name ?? "Category")
                    : `${categoryFilter.length} categories`}
                </Text>
                <TouchableOpacity onPress={clearCategoryFilter} hitSlop={8}>
                  <Ionicons name="close" size={11} color="#15803d" />
                </TouchableOpacity>
              </TouchableOpacity>
            )}
            {tagFilter.map((id) => {
              const tag = availableTags.find((t) => t.id === id);
              if (!tag) return null;
              return (
                <TouchableOpacity
                  key={`tag-${id}`}
                  onPress={() => removeTagFilter(id)}
                  activeOpacity={0.7}
                  className="flex-row items-center gap-1.5 bg-brand-50 dark:bg-brand-900/20 border border-brand-200 dark:border-brand-800 rounded-full px-2.5 py-1"
                >
                  <View className="w-2 h-2 rounded-full" style={{ backgroundColor: tag.color }} />
                  <Text className="text-brand-700 dark:text-brand-400 text-xs font-medium">{tag.name}</Text>
                  <Ionicons name="close" size={11} color="#15803d" />
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        {/* Type filter */}
        <View className="flex-row bg-gray-100 dark:bg-gray-800 rounded-2xl p-1 gap-1">
          {(["all", "income", "expense"] as TypeFilter[]).map((t) => (
            <TouchableOpacity
              key={t}
              onPress={() => handleTypeFilter(t)}
              className={`flex-1 py-1.5 rounded-xl items-center ${
                typeFilter === t
                  ? t === "expense" ? "bg-red-500"
                  : t === "income"  ? "bg-green-600"
                  : "bg-brand-600"
                  : ""
              }`}
            >
              <Text className={`text-xs font-semibold capitalize ${
                typeFilter === t ? "text-white" : "text-gray-500 dark:text-gray-400"
              }`}>
                {t === "all" ? "All" : t}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      <FlatList
        ref={listRef}
        data={sortedItems}
        keyExtractor={(item) => item.id.toString()}
        contentContainerClassName="px-4 gap-2 pb-6"
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />
        }
        renderItem={({ item }) => (
          <TransactionCard item={item} onDelete={handleDelete} />
        )}
        ListEmptyComponent={
          <View className="items-center justify-center py-20 gap-3">
            <View className="w-20 h-20 rounded-full bg-gray-100 dark:bg-gray-800 items-center justify-center">
              <Ionicons
                name={isFiltered ? "search-outline" : "receipt-outline"}
                size={36}
                color="#9ca3af"
              />
            </View>
            <Text className="text-gray-600 dark:text-gray-400 font-semibold">
              {isFiltered ? "No matching transactions" : "No transactions yet"}
            </Text>
            <Text className="text-gray-400 dark:text-gray-500 text-sm text-center px-8">
              {isFiltered
                ? "Try a different search term or filter"
                : "Tap the Add tab to record your first transaction"}
            </Text>
          </View>
        }
      />

      {aggDisplay !== null && (
        <View className="flex-row justify-end items-center gap-2 px-4 py-2 border-t border-gray-100 dark:border-gray-800 bg-gray-50 dark:bg-gray-950">
          <Text className="text-xs text-gray-400 dark:text-gray-500 font-medium">{aggLabel}</Text>
          <Text className="text-base font-bold text-gray-900 dark:text-gray-100">{aggDisplay}</Text>
        </View>
      )}
    </SafeAreaView>
  );
}
