import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import type * as NotificationsType from "expo-notifications";

const CHANNEL_ID = "reminders";
const KEY_ENABLED      = "ft_reminder_enabled";
const KEY_HOUR         = "ft_reminder_hour";
const KEY_MINUTE       = "ft_reminder_minute";
const KEY_CUSTOM_TIMES = "ft_reminder_custom_times";

export type TimeSlot = { hour: number; minute: number };

export type ReminderSettings = {
  enabled:     boolean;
  hour:        number;
  minute:      number;
  customTimes: TimeSlot[];
};

export const TIME_PRESETS: { label: string; hour: number; minute: number }[] = [
  { label: "8:00 AM", hour: 8,  minute: 0 },
  { label: "10:00 PM", hour: 22, minute: 0 },
];

export const DEFAULT_SETTINGS: ReminderSettings = {
  enabled:     false,
  hour:        22,
  minute:      0,
  customTimes: [],
};

let cachedNotifications: typeof NotificationsType | null | undefined;

function N(): typeof NotificationsType | null {
  if (cachedNotifications !== undefined) return cachedNotifications;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    cachedNotifications = require("expo-notifications") as typeof NotificationsType;
  } catch {
    cachedNotifications = null;
  }
  return cachedNotifications;
}

// Tells the OS to show notifications even when the app is in the foreground.
export function setupNotificationHandler() {
  const Notifications = N();
  if (!Notifications) return;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList:   true,
      shouldPlaySound:  true,
      shouldSetBadge:   false,
    }),
  });
}

// Sets up the Android notification channel. Call once on app startup.
export async function setupNotificationChannel() {
  if (Platform.OS !== "android") return;
  const Notifications = N();
  if (!Notifications) return;
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name:       "Expense Reminders",
    importance: Notifications.AndroidImportance.DEFAULT,
    vibrationPattern: [0, 250, 250, 250],
  });
}

// Requests permission. Returns true if granted.
export async function requestNotificationPermission(): Promise<boolean> {
  const Notifications = N();
  if (!Notifications) return false;
  const { status: existing } = await Notifications.getPermissionsAsync();
  if (existing === "granted") return true;
  const { status } = await Notifications.requestPermissionsAsync();
  return status === "granted";
}

// Cancels any existing reminder and schedules a new one at the given time.
export async function scheduleReminder(hour: number, minute: number) {
  const Notifications = N();
  if (!Notifications) return;
  await Notifications.cancelScheduledNotificationAsync("daily-reminder").catch(() => {});
  await Notifications.scheduleNotificationAsync({
    identifier: "daily-reminder",
    content: {
      title: "Log your expenses",
      body:  "Don't forget to record today's transactions.",
      sound: true,
    },
    trigger: {
      type:   Notifications.SchedulableTriggerInputTypes.DAILY,
      hour,
      minute,
      ...(Platform.OS === "android" ? { channelId: CHANNEL_ID } : {}),
    },
  });
}

// Cancels the daily reminder.
export async function cancelReminder() {
  const Notifications = N();
  if (!Notifications) return;
  await Notifications.cancelScheduledNotificationAsync("daily-reminder").catch(() => {});
}

// Schedules a phone notification at 9 AM on the next due date for a recurring transaction.
// Silently no-ops if the due date is already past or permissions are denied.
export async function scheduleRecurringNotification(
  id: number,
  name: string,
  amount: number,
  frequency: string,
  nextDue: string   // YYYY-MM-DD
) {
  const Notifications = N();
  if (!Notifications) return;

  const [yr, mo, dy] = nextDue.split("-").map(Number);
  const triggerDate = new Date(yr, mo - 1, dy, 9, 0, 0, 0);

  if (triggerDate <= new Date()) return;

  const freqLabel = frequency.charAt(0).toUpperCase() + frequency.slice(1);
  const identifier = `recurring-${id}`;
  const amtStr = amount.toLocaleString("en-IN", { maximumFractionDigits: 2 });

  const granted = await requestNotificationPermission();
  if (!granted) return;

  try {
    await Notifications.cancelScheduledNotificationAsync(identifier).catch(() => {});
    await Notifications.scheduleNotificationAsync({
      identifier,
      content: {
        title: `${freqLabel}: ${name}`,
        body:  `₹${amtStr} is due today. Tap to log it.`,
        sound: true,
        data:  { type: "recurring", transactionId: id },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: triggerDate,
        ...(Platform.OS === "android" ? { channelId: CHANNEL_ID } : {}),
      },
    });
  } catch {
    // Scheduling failed — in-app notification still works
  }
}

// Cancels the scheduled phone notification for a recurring transaction.
export async function cancelRecurringNotification(id: number) {
  const Notifications = N();
  if (!Notifications) return;
  await Notifications.cancelScheduledNotificationAsync(`recurring-${id}`).catch(() => {});
}

// Persists reminder settings to SecureStore.
export async function saveReminderSettings(settings: ReminderSettings) {
  await Promise.all([
    SecureStore.setItemAsync(KEY_ENABLED,      settings.enabled ? "true" : "false"),
    SecureStore.setItemAsync(KEY_HOUR,         String(settings.hour)),
    SecureStore.setItemAsync(KEY_MINUTE,       String(settings.minute)),
    SecureStore.setItemAsync(KEY_CUSTOM_TIMES, JSON.stringify(settings.customTimes)),
  ]);
}

// Loads reminder settings from SecureStore. Returns defaults if not set.
export async function loadReminderSettings(): Promise<ReminderSettings> {
  const [enabled, hour, minute, customRaw] = await Promise.all([
    SecureStore.getItemAsync(KEY_ENABLED),
    SecureStore.getItemAsync(KEY_HOUR),
    SecureStore.getItemAsync(KEY_MINUTE),
    SecureStore.getItemAsync(KEY_CUSTOM_TIMES),
  ]);
  let customTimes: TimeSlot[] = [];
  if (customRaw) {
    try { customTimes = JSON.parse(customRaw); } catch { /* ignore corrupt data */ }
  }
  const parsedHour = hour !== null ? parseInt(hour, 10) : NaN;
  const parsedMinute = minute !== null ? parseInt(minute, 10) : NaN;
  return {
    enabled:     enabled === "true",
    hour:        Number.isFinite(parsedHour) && parsedHour >= 0 && parsedHour <= 23 ? parsedHour : DEFAULT_SETTINGS.hour,
    minute:      Number.isFinite(parsedMinute) && parsedMinute >= 0 && parsedMinute <= 59 ? parsedMinute : DEFAULT_SETTINGS.minute,
    customTimes,
  };
}
