import { useState, useEffect, useRef } from "react";
import {
  View, Text, TouchableOpacity, FlatList, Modal,
  TouchableWithoutFeedback, Alert,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useColorScheme } from "nativewind";
import ReanimatedSwipeable, { type SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable";
import Animated, { useAnimatedStyle, interpolate, type SharedValue } from "react-native-reanimated";
import {
  getAppNotifications, deleteAppNotification, markAllNotificationsRead,
  advanceRecurringNextDue, type NotificationWithTransaction,
} from "@/db/queries";
import { scheduleRecurringNotification } from "@/lib/notifications";
import { useEditStore } from "@/stores/edit-store";
import { useNotificationsStore } from "@/stores/notifications-store";
import type { TransactionWithMeta } from "@/db/queries";

function DeleteAction({ drag, onPress }: { drag: SharedValue<number>; onPress: () => void }) {
  const style = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(drag.value, [-80, -40], [1, 0.7], "clamp") }],
    opacity: interpolate(drag.value, [-72, -40], [1, 0], "clamp"),
  }));
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.85}
      className="bg-red-500 w-20 rounded-2xl items-center justify-center ml-2"
    >
      <Animated.View style={style} className="items-center gap-1">
        <Ionicons name="trash-outline" size={22} color="#ffffff" />
        <Text className="text-white text-xs font-bold">Delete</Text>
      </Animated.View>
    </TouchableOpacity>
  );
}

function NotifRow({
  notif,
  onLogNow,
  onDelete,
}: {
  notif: NotificationWithTransaction;
  onLogNow: (n: NotificationWithTransaction) => void;
  onDelete: (id: number) => void;
}) {
  const swipeRef = useRef<SwipeableMethods>(null);

  function confirmDelete() {
    swipeRef.current?.close();
    Alert.alert("Remove Reminder", "Remove this notification?", [
      { text: "Cancel", style: "cancel" },
      { text: "Remove", style: "destructive", onPress: () => onDelete(notif.id) },
    ]);
  }

  return (
    <ReanimatedSwipeable
      ref={swipeRef}
      friction={2}
      rightThreshold={40}
      renderRightActions={(_, drag) => (
        <DeleteAction drag={drag} onPress={confirmDelete} />
      )}
    >
      <View className={`bg-white dark:bg-gray-900 rounded-2xl px-4 py-3 gap-2 border ${
        notif.isRead ? "border-gray-100 dark:border-gray-800" : "border-brand-200 dark:border-brand-800"
      }`}>
        <View className="flex-row items-start gap-2">
          <View className="flex-1">
            <Text className="text-gray-900 dark:text-gray-100 font-semibold text-sm" numberOfLines={1}>
              {notif.title}
            </Text>
            <Text className="text-gray-500 dark:text-gray-400 text-xs mt-0.5" numberOfLines={2}>
              {notif.body}
            </Text>
          </View>
          {!notif.isRead && (
            <View className="w-2 h-2 rounded-full bg-brand-500 mt-1 flex-shrink-0" />
          )}
        </View>
        <View className="flex-row items-center justify-between">
          <View className="bg-gray-100 dark:bg-gray-800 px-2 py-0.5 rounded-full">
            <Text className="text-gray-500 dark:text-gray-400 text-xs">Due {notif.dueDate}</Text>
          </View>
          <TouchableOpacity
            onPress={() => onLogNow(notif)}
            className="bg-brand-600 px-3 py-1.5 rounded-xl"
            activeOpacity={0.8}
          >
            <Text className="text-white text-xs font-bold">Log Now</Text>
          </TouchableOpacity>
        </View>
      </View>
    </ReanimatedSwipeable>
  );
}

type Props = {
  visible: boolean;
  onClose: () => void;
};

export function NotificationsSheet({ visible, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const [notifications, setNotifications] = useState<NotificationWithTransaction[]>([]);
  const setTemplate = useEditStore((s) => s.setTemplate);
  const refreshUnreadCount = useNotificationsStore((s) => s.refreshUnreadCount);

  useEffect(() => {
    if (visible) {
      loadAndMarkRead();
    }
  }, [visible]);

  async function loadAndMarkRead() {
    try {
      const notifs = await getAppNotifications();
      setNotifications(notifs);
      // UI is now responsive — finish writes in background
      markAllNotificationsRead()
        .then(() => refreshUnreadCount())
        .catch(() => { /* DB write failed — badge will refresh on next focus */ });
    } catch {
      // DB not ready (shouldn't open sheet before migrations, but guard anyway)
    }
  }

  async function handleLogNow(notif: NotificationWithTransaction) {
    if (notif.transactionRecurringFrequency) {
      const newNextDue = await advanceRecurringNextDue(notif.recurringTransactionId, notif.transactionRecurringFrequency);
      if (newNextDue) {
        scheduleRecurringNotification(notif.recurringTransactionId, notif.transactionName, notif.transactionAmount, notif.transactionRecurringFrequency, newNextDue);
      }
    }

    const template: TransactionWithMeta = {
      id: notif.recurringTransactionId,
      name: notif.transactionName,
      amount: notif.transactionAmount,
      type: notif.transactionType,
      paymentMethod: notif.transactionPaymentMethod,
      notes: notif.transactionNotes,
      transactionDate: new Date(),
      isRecurring: false,
      recurringFrequency: null,
      recurringNextDue: null,
      createdAt: new Date(),
      categoryId: notif.transactionCategoryId,
      categoryName: "",
      categoryColor: "",
      categoryIcon: null,
      tagIds: [],
      tagNames: [],
    };

    setTemplate(template);
    onClose();
    router.navigate("/(tabs)/add");
  }

  async function handleDelete(id: number) {
    await deleteAppNotification(id);
    setNotifications((prev) => prev.filter((n) => n.id !== id));
    await refreshUnreadCount();
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <TouchableWithoutFeedback onPress={onClose}>
        <View className="flex-1 bg-black/40 justify-end">
          <TouchableWithoutFeedback>
            <View
              className="rounded-t-3xl"
              style={{
                backgroundColor: isDark ? "#111827" : "#ffffff",
                maxHeight: "75%",
                paddingBottom: Math.max(insets.bottom, 16),
              }}
            >
              {/* Handle */}
              <View className="items-center pt-3 pb-1">
                <View className="w-10 h-1 rounded-full bg-gray-200 dark:bg-gray-700" />
              </View>

              {/* Header */}
              <View className="flex-row items-center justify-between px-4 py-3 border-b border-gray-100 dark:border-gray-800">
                <Text className="text-gray-900 dark:text-gray-100 text-base font-semibold">
                  Notifications{notifications.length > 0 ? ` (${notifications.length})` : ""}
                </Text>
                <TouchableOpacity onPress={onClose} hitSlop={8}>
                  <Ionicons name="close" size={20} color="#9ca3af" />
                </TouchableOpacity>
              </View>

              {/* List */}
              {notifications.length === 0 ? (
                <View className="items-center py-16 gap-3">
                  <View className="w-16 h-16 rounded-full bg-gray-100 dark:bg-gray-800 items-center justify-center">
                    <Ionicons name="notifications-off-outline" size={30} color="#9ca3af" />
                  </View>
                  <Text className="text-gray-500 dark:text-gray-400 font-medium">All caught up</Text>
                  <Text className="text-gray-400 dark:text-gray-500 text-sm text-center px-8">
                    Recurring transaction reminders will appear here
                  </Text>
                </View>
              ) : (
                <FlatList
                  data={notifications}
                  keyExtractor={(item) => item.id.toString()}
                  contentContainerStyle={{ padding: 16 }}
                  ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
                  showsVerticalScrollIndicator={false}
                  renderItem={({ item }) => (
                    <NotifRow
                      notif={item}
                      onLogNow={handleLogNow}
                      onDelete={handleDelete}
                    />
                  )}
                />
              )}
            </View>
          </TouchableWithoutFeedback>
        </View>
      </TouchableWithoutFeedback>
    </Modal>
  );
}
