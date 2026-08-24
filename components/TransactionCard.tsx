import { useRef } from "react";
import { View, Text, Alert, TouchableOpacity as RNTouchableOpacity } from "react-native";
import { TouchableOpacity } from "react-native-gesture-handler";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useEditStore } from "@/stores/edit-store";
import ReanimatedSwipeable, {
  type SwipeableMethods,
} from "react-native-gesture-handler/ReanimatedSwipeable";
import Animated, {
  useAnimatedStyle,
  interpolate,
  type SharedValue,
} from "react-native-reanimated";
import type { TransactionWithMeta } from "@/db/queries";
import { CategoryIcon } from "@/components/CategoryIcon";

// ─── Helpers ─────────────────────────────────────────────────────────────────

const PAYMENT_LABELS = { cash: "Cash", upi: "UPI", credit_card: "Card" };

function formatAmount(amount: number, type: "income" | "expense"): string {
  const formatted = amount.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${type === "income" ? "+" : "-"}₹${formatted}`;
}

function formatDate(date: Date): string {
  const today = new Date();
  const d = new Date(date);
  if (d.toDateString() === today.toDateString()) return "Today";
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

// ─── Delete action revealed on swipe ─────────────────────────────────────────

function DeleteAction({
  drag,
  onPress,
}: {
  drag: SharedValue<number>;
  onPress: () => void;
}) {
  const style = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(drag.value, [-80, -40], [1, 0.7], "clamp") }],
    opacity: interpolate(drag.value, [-72, -40], [1, 0], "clamp"),
  }));

  return (
    <RNTouchableOpacity
      onPress={onPress}
      activeOpacity={0.85}
      className="bg-red-500 w-20 rounded-2xl items-center justify-center ml-2"
    >
      <Animated.View style={style} className="items-center gap-1">
        <Ionicons name="trash-outline" size={22} color="#ffffff" />
        <Text className="text-white text-xs font-bold">Delete</Text>
      </Animated.View>
    </RNTouchableOpacity>
  );
}

// ─── Card ─────────────────────────────────────────────────────────────────────

type Props = {
  item: TransactionWithMeta;
  onDelete: (id: number) => void;
};

export function TransactionCard({ item, onDelete }: Props) {
  const swipeRef = useRef<SwipeableMethods>(null);
  const setPending = useEditStore((s) => s.setPending);

  function confirmDelete() {
    swipeRef.current?.close();
    Alert.alert(
      "Delete Transaction",
      `Delete "${item.name}"? This cannot be undone.`,
      [
        { text: "Cancel", style: "cancel" },
        { text: "Delete", style: "destructive", onPress: () => onDelete(item.id) },
      ]
    );
  }

  const amountColor = item.type === "income" ? "#16a34a" : "#ef4444";

  return (
    <ReanimatedSwipeable
      ref={swipeRef}
      friction={2}
      rightThreshold={40}
      renderRightActions={(_, drag) => (
        <DeleteAction drag={drag} onPress={confirmDelete} />
      )}
    >
      <TouchableOpacity
        activeOpacity={0.7}
        onLongPress={() => { setPending(item); router.push("/edit-transaction"); }}
        delayLongPress={350}
      >
        <View className="bg-white dark:bg-gray-900 rounded-2xl px-4 py-3 flex-row items-center gap-3 border border-gray-100 dark:border-gray-800">
          {/* Category icon */}
          <View
            className="w-11 h-11 rounded-full items-center justify-center shrink-0"
            style={{ backgroundColor: item.categoryColor + "22" }}
          >
            <CategoryIcon icon={item.categoryIcon} color={item.categoryColor} size={20} />
          </View>

          {/* Main content */}
          <View className="flex-1 gap-0.5">
            <Text className="text-gray-900 dark:text-gray-100 font-semibold" numberOfLines={1}>
              {item.name}
            </Text>
            <View className="flex-row items-center gap-1.5">
              <Text className="text-gray-400 dark:text-gray-500 text-xs shrink-1" numberOfLines={1}>
                {item.categoryName}
              </Text>
              <Text className="text-gray-300 dark:text-gray-600 text-xs shrink-0" style={{ flexShrink: 0, lineHeight: 18 }}>·</Text>
              <Text className="text-gray-400 dark:text-gray-500 text-xs shrink-0" style={{ flexShrink: 0, lineHeight: 18 }}>
                {PAYMENT_LABELS[item.paymentMethod]}
              </Text>
              {item.isRecurring && (
                <>
                  <Text className="text-gray-300 dark:text-gray-600 text-xs shrink-0">·</Text>
                  <Ionicons name="repeat-outline" size={11} color="#9ca3af" />
                </>
              )}
            </View>
            {item.tagNames.length > 0 && (
              <View className="flex-row gap-1 flex-wrap mt-0.5">
                {item.tagNames.map((tag) => (
                  <View key={tag} className="bg-gray-100 dark:bg-gray-800 rounded-full px-2 py-0.5">
                    <Text className="text-gray-500 dark:text-gray-400 text-xs">{tag}</Text>
                  </View>
                ))}
              </View>
            )}
          </View>

          {/* Amount + date */}
          <View className="items-end gap-1 shrink-0">
            <Text style={{ color: amountColor }} className="font-bold text-base">
              {formatAmount(item.amount, item.type)}
            </Text>
            <Text className="text-gray-400 dark:text-gray-500 text-xs" style={{ lineHeight: 18 }}>
              {formatDate(item.transactionDate)}
            </Text>
          </View>
        </View>
      </TouchableOpacity>
    </ReanimatedSwipeable>
  );
}
