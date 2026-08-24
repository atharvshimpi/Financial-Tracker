import { useState, useCallback, useRef } from "react";
import { View, Text, FlatList, RefreshControl, TouchableOpacity, Alert } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import ReanimatedSwipeable, { type SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable";
import Animated, { useAnimatedStyle, interpolate, type SharedValue } from "react-native-reanimated";

import { getFilteredTransactions, removeRecurringFromTransaction, advanceRecurringNextDue, type TransactionWithMeta } from "@/db/queries";
import { CategoryIcon } from "@/components/CategoryIcon";
import { useEditStore } from "@/stores/edit-store";
import { cancelRecurringNotification, scheduleRecurringNotification } from "@/lib/notifications";

const PAYMENT_LABELS = { cash: "Cash", upi: "UPI", credit_card: "Card" };
const FREQ_LABELS: Record<string, string> = { daily: "Daily", weekly: "Weekly", monthly: "Monthly", yearly: "Yearly" };

function formatNextDue(s: string): string {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

function formatAmount(amount: number, type: "income" | "expense"): string {
  const formatted = amount.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${type === "income" ? "+" : "-"}₹${formatted}`;
}

function StopAction({ drag, onPress }: { drag: SharedValue<number>; onPress: () => void }) {
  const style = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(drag.value, [-80, -40], [1, 0.7], "clamp") }],
    opacity: interpolate(drag.value, [-72, -40], [1, 0], "clamp"),
  }));
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.85}
      className="bg-orange-500 w-20 rounded-2xl items-center justify-center ml-2"
    >
      <Animated.View style={style} className="items-center gap-1">
        <Ionicons name="stop-circle-outline" size={22} color="#ffffff" />
        <Text className="text-white text-xs font-bold" style={{ lineHeight: 18 }}>Stop</Text>
      </Animated.View>
    </TouchableOpacity>
  );
}

function RecurringRow({
  item,
  onLogAgain,
  onEdit,
  onDelete,
}: {
  item: TransactionWithMeta;
  onLogAgain: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const swipeRef = useRef<SwipeableMethods>(null);
  const amountColor = item.type === "income" ? "#16a34a" : "#ef4444";

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const isOverdue = item.recurringNextDue
    ? (() => { const [y, m, d] = item.recurringNextDue!.split("-").map(Number); return new Date(y, m - 1, d) < today; })()
    : false;

  function confirmStop() {
    swipeRef.current?.close();
    Alert.alert(
      "Stop Recurring",
      `"${item.name}" will no longer repeat. The transaction history is kept.`,
      [
        { text: "Cancel", style: "cancel" },
        { text: "Stop", style: "destructive", onPress: onDelete },
      ]
    );
  }

  return (
    <ReanimatedSwipeable
      ref={swipeRef}
      friction={2}
      rightThreshold={40}
      renderRightActions={(_, drag) => (
        <StopAction drag={drag} onPress={confirmStop} />
      )}
    >
      <TouchableOpacity
        activeOpacity={0.7}
        onLongPress={onEdit}
        delayLongPress={350}
        className="bg-white dark:bg-gray-900 rounded-2xl px-4 py-3 flex-row items-center gap-3 border border-gray-100 dark:border-gray-800"
      >
        {/* Category icon */}
        <View
          className="w-11 h-11 rounded-full items-center justify-center shrink-0"
          style={{ backgroundColor: item.categoryColor + "22" }}
        >
          <CategoryIcon icon={item.categoryIcon} color={item.categoryColor} size={20} />
        </View>

        {/* Details */}
        <View className="flex-1 gap-0.5">
          <Text className="text-gray-900 dark:text-gray-100 font-semibold" numberOfLines={1}>
            {item.name}
          </Text>
          <Text className="text-gray-400 dark:text-gray-500 text-xs">
            {item.categoryName} · {PAYMENT_LABELS[item.paymentMethod]}
          </Text>
          {(item.recurringFrequency || item.recurringNextDue) && (
            <View className="flex-row items-center gap-1 mt-0.5">
              {item.recurringFrequency && (
                <Text className="text-brand-600 dark:text-brand-400 text-xs font-semibold">
                  {FREQ_LABELS[item.recurringFrequency] ?? item.recurringFrequency}
                </Text>
              )}
              {item.recurringFrequency && item.recurringNextDue && (
                <Text className="text-gray-300 dark:text-gray-600 text-xs">·</Text>
              )}
              {item.recurringNextDue && (
                <Text className={`text-xs ${isOverdue ? "text-orange-500 dark:text-orange-400 font-medium" : "text-gray-400 dark:text-gray-500"}`} style={{ lineHeight: 18 }}>
                  {isOverdue ? "Overdue" : "Due"} {formatNextDue(item.recurringNextDue)}
                </Text>
              )}
            </View>
          )}
        </View>

        {/* Amount + Log Again */}
        <View className="items-end gap-2 shrink-0">
          <Text style={{ color: amountColor }} className="font-bold text-base">
            {formatAmount(item.amount, item.type)}
          </Text>
          <TouchableOpacity
            onPress={onLogAgain}
            hitSlop={8}
            className="flex-row items-center gap-1 bg-brand-50 dark:bg-brand-900/20 rounded-full px-3 py-1"
          >
            <Ionicons name="add-circle-outline" size={14} color="#15803d" />
            <Text className="text-brand-700 dark:text-brand-400 text-xs font-semibold" style={{ lineHeight: 18 }}>Log Again</Text>
          </TouchableOpacity>
        </View>
      </TouchableOpacity>
    </ReanimatedSwipeable>
  );
}

export default function RecurringScreen() {
  const [items, setItems] = useState<TransactionWithMeta[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const { setPending, setTemplate } = useEditStore();

  const load = useCallback(async () => {
    const rows = await getFilteredTransactions({ isRecurring: true });
    setItems(rows);
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function handleRefresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  async function handleLogAgain(item: TransactionWithMeta) {
    if (item.recurringFrequency) {
      const newNextDue = await advanceRecurringNextDue(item.id, item.recurringFrequency);
      if (newNextDue) {
        scheduleRecurringNotification(item.id, item.name, item.amount, item.recurringFrequency, newNextDue);
        setItems((prev) => prev.map((t) => t.id === item.id ? { ...t, recurringNextDue: newNextDue } : t));
      }
    }
    setTemplate({ ...item, isRecurring: false, recurringFrequency: null, recurringNextDue: null });
    router.navigate("/(tabs)/add");
  }

  function handleEdit(item: TransactionWithMeta) {
    setPending(item);
    router.push("/edit-transaction");
  }

  async function handleDelete(item: TransactionWithMeta) {
    await cancelRecurringNotification(item.id);
    await removeRecurringFromTransaction(item.id);
    setItems((prev) => prev.filter((t) => t.id !== item.id));
  }

  return (
    <SafeAreaView className="flex-1 bg-gray-50 dark:bg-gray-950" edges={["bottom"]}>
      <FlatList
        data={items}
        keyExtractor={(item) => item.id.toString()}
        contentContainerClassName="px-4 gap-2 pb-6 pt-2"
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />}
        renderItem={({ item }) => (
          <RecurringRow
            item={item}
            onLogAgain={() => handleLogAgain(item)}
            onEdit={() => handleEdit(item)}
            onDelete={() => handleDelete(item)}
          />
        )}
        ListEmptyComponent={
          <View className="items-center justify-center py-20 gap-3">
            <View className="w-20 h-20 rounded-full bg-brand-50 dark:bg-brand-900/20 items-center justify-center">
              <Ionicons name="repeat-outline" size={36} color="#15803d" />
            </View>
            <Text className="text-gray-600 dark:text-gray-400 font-semibold">No recurring transactions</Text>
            <Text className="text-gray-400 dark:text-gray-500 text-sm text-center px-8">
              Toggle "Recurring" when adding a transaction to track it here
            </Text>
          </View>
        }
      />
    </SafeAreaView>
  );
}
