import { memo, useCallback, useState, useEffect, useRef } from "react";
import {
  View, Text, TouchableOpacity, FlatList, Modal,
  Pressable, Alert,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useColorScheme } from "nativewind";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import ReanimatedSwipeable, { type SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable";
import {
  getAppNotifications, dismissAppNotification, dismissAllAppNotifications, markAllNotificationsRead,
  type NotificationWithTransaction, type TransactionWithMeta,
} from "@/db/queries";
import { useEditStore } from "@/stores/edit-store";
import { useNotificationsStore } from "@/stores/notifications-store";
import { SwipeAction } from "@/components/SwipeAction";

const ItemSeparator = () => <View style={{ height: 8 }} />;

const NotifRow = memo(function NotifRow({
  notif,
  onLogNow,
  onDismiss,
}: {
  notif: NotificationWithTransaction;
  onLogNow: (n: NotificationWithTransaction) => void;
  onDismiss: (id: number) => void;
}) {
  const swipeRef = useRef<SwipeableMethods>(null);

  function handleDismiss() {
    swipeRef.current?.close();
    onDismiss(notif.id);
  }

  return (
    <ReanimatedSwipeable
      ref={swipeRef}
      friction={2}
      rightThreshold={40}
      renderRightActions={(_, drag) => (
        <SwipeAction drag={drag} onPress={handleDismiss} />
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
          <View className="flex-row items-center gap-2 flex-shrink-0">
            {!notif.isRead && (
              <View className="w-2 h-2 rounded-full bg-brand-500" />
            )}
            <TouchableOpacity
              onPress={handleDismiss}
              hitSlop={10}
              activeOpacity={0.6}
              accessibilityLabel="Dismiss notification"
              className="w-7 h-7 rounded-full items-center justify-center bg-gray-100 dark:bg-gray-800"
            >
              <Ionicons name="close" size={14} color="#9ca3af" />
            </TouchableOpacity>
          </View>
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
});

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
  const setRecurringSource = useEditStore((s) => s.setRecurringSource);
  const refreshUnreadCount = useNotificationsStore((s) => s.refreshUnreadCount);

  const loadAndMarkRead = useCallback(async () => {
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
  }, [refreshUnreadCount]);

  useEffect(() => {
    if (visible) {
      loadAndMarkRead();
    }
  }, [visible, loadAndMarkRead]);

  const handleLogNow = useCallback((notif: NotificationWithTransaction) => {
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
      tagIds: notif.tagIds,
      tagNames: notif.tagNames,
    };

    setTemplate(template);
    setRecurringSource({
      recurringTransactionId: notif.recurringTransactionId,
      frequency: notif.transactionRecurringFrequency,
      name: notif.transactionName,
      amount: notif.transactionAmount,
      notificationId: notif.id,
    });
    onClose();
    router.navigate("/(tabs)/add");
  }, [setTemplate, setRecurringSource, onClose]);

  const handleDismiss = useCallback(async (id: number) => {
    try {
      await dismissAppNotification(id);
      setNotifications((prev) => prev.filter((n) => n.id !== id));
      await refreshUnreadCount();
    } catch {
      Alert.alert("Error", "Could not clear notification. Please try again.");
    }
  }, [refreshUnreadCount]);

  const handleClearAll = useCallback(() => {
    if (notifications.length === 0) return;
    Alert.alert(
      "Clear All Notifications",
      "Dismiss all current reminders? Your recurring schedules won't be affected.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Clear All",
          style: "destructive",
          onPress: async () => {
            try {
              await dismissAllAppNotifications();
              setNotifications([]);
              await refreshUnreadCount();
            } catch {
              Alert.alert("Error", "Could not clear notifications. Please try again.");
            }
          },
        },
      ]
    );
  }, [notifications.length, refreshUnreadCount]);

  const renderItem = useCallback(({ item }: { item: NotificationWithTransaction }) => (
    <NotifRow
      notif={item}
      onLogNow={handleLogNow}
      onDismiss={handleDismiss}
    />
  ), [handleLogNow, handleDismiss]);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <View className="flex-1 bg-black/40 justify-end">
          <Pressable className="flex-1" onPress={onClose} />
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
              <View className="flex-row items-center gap-3">
                {notifications.length > 0 && (
                  <TouchableOpacity onPress={handleClearAll} hitSlop={8} activeOpacity={0.7}>
                    <Text className="text-red-500 dark:text-red-400 text-xs font-semibold">
                      Clear all
                    </Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity onPress={onClose} hitSlop={8}>
                  <Ionicons name="close" size={20} color="#9ca3af" />
                </TouchableOpacity>
              </View>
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
                ItemSeparatorComponent={ItemSeparator}
                showsVerticalScrollIndicator={false}
                renderItem={renderItem}
              />
            )}
          </View>
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}
