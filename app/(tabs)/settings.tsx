import { useEffect, useMemo, useRef, useState } from "react";
import { View, Text, TouchableOpacity, ScrollView, Alert, Switch, Modal, TouchableWithoutFeedback } from "react-native";
import DateTimePicker, { type DateTimePickerEvent } from "@react-native-community/datetimepicker";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useCycleStore } from "@/stores/settings-store";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useColorScheme } from "nativewind";
import { requireOptionalNativeModule } from "expo-modules-core";
import { useAppStore } from "@/stores/lock-store";
import { loadSavedColorScheme, saveColorScheme, type AppColorScheme } from "@/lib/theme";
import { toLocalDateStr } from "@/lib/dates";
import { getFilteredTransactions, type TransactionWithMeta } from "@/db/queries";
import { importCsv, validateCsvHeaders } from "@/lib/csvImport";
import { generateAndShareReport, REPORT_PERIODS, type ReportPeriodKey } from "@/lib/reportGenerator";
import { getAppBuildInfo } from "@/lib/appUpdater";
import { AboutSheet } from "@/components/AboutSheet";
import {
  loadReminderSettings, saveReminderSettings,
  requestNotificationPermission, scheduleReminder, cancelReminder,
  TIME_PRESETS, type ReminderSettings,
} from "@/lib/notifications";

// Probe at load time — null until dev client is rebuilt with these native modules
const hasFileSystem = requireOptionalNativeModule("FileSystem") !== null;
const hasNotifications = requireOptionalNativeModule("ExpoNotificationScheduler") !== null;

const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];


function formatCycleDate(iso: string) {
  const d = new Date(iso + "T00:00:00");
  return `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}

type MenuItem = {
  icon: keyof typeof Ionicons.glyphMap;
  iconColor: string;
  iconBg: string;
  title: string;
  sub: string;
  route: "/(settings)/categories" | "/(settings)/tags" | "/(settings)/recurring";
};

const MENU: MenuItem[] = [
  {
    icon: "grid-outline",
    iconColor: "#8b5cf6",
    iconBg: "#8b5cf622",
    title: "Categories",
    sub: "Manage income & expense categories",
    route: "/(settings)/categories",
  },
  {
    icon: "pricetag-outline",
    iconColor: "#0ea5e9",
    iconBg: "#0ea5e922",
    title: "Tags",
    sub: "Create and manage tags",
    route: "/(settings)/tags",
  },
  {
    icon: "repeat-outline",
    iconColor: "#10b981",
    iconBg: "#10b98122",
    title: "Recurring",
    sub: "View and re-log recurring transactions",
    route: "/(settings)/recurring",
  },
];

function buildCsv(txns: TransactionWithMeta[]): string {
  const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const header = "Date,Name,Type,Amount,Category,Payment,Tags,Notes,Recurring,Frequency,NextDue";
  const rows = txns.map((t) => [
    toLocalDateStr(new Date(t.transactionDate)),
    esc(t.name),
    t.type,
    t.amount.toFixed(2),
    esc(t.categoryName),
    t.paymentMethod,
    t.tagNames.length > 0 ? esc(t.tagNames.join(", ")) : "",
    t.notes ? esc(t.notes) : "",
    t.isRecurring ? "Yes" : "No",
    t.isRecurring && t.recurringFrequency ? t.recurringFrequency : "",
    t.isRecurring && t.recurringNextDue ? t.recurringNextDue : "",
  ].join(","));
  return [header, ...rows].join("\n");
}

export default function SettingsScreen() {
  const lock = useAppStore((s) => s.lock);
  const insets = useSafeAreaInsets();
  const { setColorScheme } = useColorScheme();
  const cycleStart = useCycleStore((s) => s.cycleStart);
  const cycleEnd = useCycleStore((s) => s.cycleEnd);
  const setCycleStart = useCycleStore((s) => s.setCycleStart);
  const setCycleEnd = useCycleStore((s) => s.setCycleEnd);
  const startCycleToday = useCycleStore((s) => s.startCycleToday);
  const clearCycle = useCycleStore((s) => s.clearCycle);

  const [showDatePicker, setShowDatePicker] = useState(false);
  const [pickerDate,     setPickerDate]     = useState(new Date());
  const [pickerField,    setPickerField]    = useState<"start" | "end">("start");

  function openDatePicker(field: "start" | "end") {
    const src = field === "start" ? cycleStart : cycleEnd;
    setPickerDate(src ? new Date(src + "T00:00:00") : new Date());
    setPickerField(field);
    setShowDatePicker(true);
  }

  function onDateChange(event: DateTimePickerEvent, date?: Date) {
    setShowDatePicker(false);
    if (event.type === "dismissed" || !date) return;
    const iso = toLocalDateStr(date);
    if (pickerField === "end" && cycleStart && iso < cycleStart) {
      Alert.alert("Invalid date", "End date cannot be earlier than the cycle start date.");
      return;
    }
    if (pickerField === "start" && cycleEnd && iso > cycleEnd) {
      Alert.alert("Invalid date", "Start date cannot be later than the cycle end date.");
      return;
    }
    if (pickerField === "start") setCycleStart(iso);
    else setCycleEnd(iso);
  }
  const [themeChoice, setThemeChoice] = useState<AppColorScheme>("system");
  const [backingUp, setBackingUp] = useState(false);
  const [importing, setImporting] = useState(false);
  const [sharingReport, setSharingReport] = useState(false);
  const [showReportPicker, setShowReportPicker] = useState(false);
  const [reminder, setReminder] = useState<ReminderSettings>({ enabled: false, hour: 22, minute: 0, customTimes: [] });
  const [showTimePicker, setShowTimePicker] = useState(false);
  const [timePickerDate, setTimePickerDate] = useState(new Date());
  const reminderBusyRef = useRef(false);
  const appInfo = useMemo(() => getAppBuildInfo(), []);
  const [showAbout, setShowAbout] = useState(false);
  const aboutSubtitle = `Version ${appInfo.version}${appInfo.buildNumber ? ` (${appInfo.buildNumber})` : ""}${appInfo.updateSource === "ota" ? " · OTA" : ""}`;

  useEffect(() => { loadReminderSettings().then(setReminder); }, []);

  useEffect(() => {
    loadSavedColorScheme().then(setThemeChoice);
  }, []);

  async function handleTheme(scheme: AppColorScheme) {
    setThemeChoice(scheme);
    setColorScheme(scheme);
    await saveColorScheme(scheme);
  }

  async function handleBackup() {
    if (!hasFileSystem) {
      Alert.alert(
        "Rebuild required",
        "Run `eas build --profile development --platform android` to enable backup.",
      );
      return;
    }

    setBackingUp(true);
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { StorageAccessFramework } = require("expo-file-system/legacy") as any;

      const txns = await getFilteredTransactions();
      const csv = buildCsv(txns);
      const now = new Date();
      const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
      const time = `${String(now.getHours()).padStart(2, "0")}-${String(now.getMinutes()).padStart(2, "0")}-${String(now.getSeconds()).padStart(2, "0")}`;
      const filename = `financial_backup_${date}_${time}`;

      // Open picker pre-navigated to [Internal Storage]/Backup
      const backupFolderUri = StorageAccessFramework.getUriForDirectoryInRoot("Backup");
      const permissions = await StorageAccessFramework.requestDirectoryPermissionsAsync(backupFolderUri);
      if (!permissions.granted) return;

      // Ensures a named subfolder exists under parentUri, creating it if needed.
      // Returns the URI of the subfolder (or parentUri on failure).
      async function ensureSubfolder(parentUri: string, name: string): Promise<string> {
        if ((decodeURIComponent(parentUri).split(/[:/]/).pop() ?? "") === name) return parentUri;
        try {
          const entries: string[] = await StorageAccessFramework.readDirectoryAsync(parentUri);
          const found = entries.find(
            (e: string) => (decodeURIComponent(e).split(/[:/]/).pop() ?? "") === name,
          );
          if (found) return found;
          return await StorageAccessFramework.makeDirectoryAsync(parentUri, name);
        } catch {
          return parentUri;
        }
      }

      // Navigate: confirmed dir → Backup → Financial Tracker
      let saveDirUri = await ensureSubfolder(permissions.directoryUri, "Backup");
      saveDirUri    = await ensureSubfolder(saveDirUri, "Financial Tracker");

      const fileUri = await StorageAccessFramework.createFileAsync(saveDirUri, filename, "text/csv");
      await StorageAccessFramework.writeAsStringAsync(fileUri, csv);

      Alert.alert("Backup saved", `Saved as ${filename}.csv`);
    } catch (e) {
      Alert.alert("Backup failed", "Could not save the backup file.");
      console.error(e);
    } finally {
      setBackingUp(false);
    }
  }

  async function handleReminderToggle(value: boolean) {
    if (!hasNotifications) {
      Alert.alert("Rebuild required", "Run `eas build --profile development --platform android` to enable reminders.");
      return;
    }
    if (reminderBusyRef.current) return;
    reminderBusyRef.current = true;
    const current = reminder;
    try {
      setReminder((prev) => ({ ...prev, enabled: value }));
      if (value) {
        const granted = await requestNotificationPermission();
        if (!granted) {
          setReminder((prev) => ({ ...prev, enabled: false }));
          Alert.alert("Permission denied", "Enable notifications for this app in Android Settings to use reminders.");
          return;
        }
        await scheduleReminder(current.hour, current.minute);
      } else {
        await cancelReminder();
      }
      await saveReminderSettings({ ...current, enabled: value });
    } finally {
      reminderBusyRef.current = false;
    }
  }

  async function handleReminderTime(hour: number, minute: number) {
    const updated = { ...reminder, hour, minute };
    setReminder(updated);
    await saveReminderSettings(updated);
    if (reminder.enabled) await scheduleReminder(hour, minute);
  }

  function openTimePicker() {
    const d = new Date();
    d.setHours(reminder.hour, reminder.minute, 0, 0);
    setTimePickerDate(d);
    setShowTimePicker(true);
  }

  async function onTimeChange(event: DateTimePickerEvent, date?: Date) {
    setShowTimePicker(false);
    if (event.type === "dismissed" || !date) return;
    await handleAddCustomTime(date.getHours(), date.getMinutes());
  }

  async function handleAddCustomTime(hour: number, minute: number) {
    const isPreset = TIME_PRESETS.some(p => p.hour === hour && p.minute === minute);
    const isDuplicate = reminder.customTimes.some(t => t.hour === hour && t.minute === minute);
    if (isPreset || isDuplicate) {
      await handleReminderTime(hour, minute);
      return;
    }
    const newCustomTimes = [...reminder.customTimes, { hour, minute }];
    const updated = { ...reminder, hour, minute, customTimes: newCustomTimes };
    setReminder(updated);
    await saveReminderSettings(updated);
    if (updated.enabled) await scheduleReminder(hour, minute);
  }

  async function handleDeleteCustomTime(index: number) {
    const deleted = reminder.customTimes[index];
    const newCustomTimes = reminder.customTimes.filter((_, i) => i !== index);
    const wasActive = deleted.hour === reminder.hour && deleted.minute === reminder.minute;
    const newHour   = wasActive ? TIME_PRESETS[0].hour   : reminder.hour;
    const newMinute = wasActive ? TIME_PRESETS[0].minute : reminder.minute;
    const updated = { ...reminder, hour: newHour, minute: newMinute, customTimes: newCustomTimes };
    setReminder(updated);
    await saveReminderSettings(updated);
    if (updated.enabled) await scheduleReminder(newHour, newMinute);
  }

  async function handleImport() {
    if (!hasFileSystem) {
      Alert.alert(
        "Rebuild required",
        "Run `eas build --profile development --platform android` to enable import.",
      );
      return;
    }

    setImporting(true);
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { File } = require("expo-file-system") as typeof import("expo-file-system");
      const picked = await (File as any).pickFileAsync(undefined, "*/*");
      const file = Array.isArray(picked) ? picked[0] : picked;
      const content = await file.text();

      // Validate headers and count rows — throws immediately if the file is invalid
      const dataRows = validateCsvHeaders(content);

      const mode = await new Promise<"append" | "replace">((resolve, reject) => {
        Alert.alert(
          "Import Options",
          `Found ${dataRows} row${dataRows !== 1 ? "s" : ""}. How would you like to import?`,
          [
            { text: "Cancel", style: "cancel", onPress: () => reject(new Error("cancel")) },
            { text: "Append", onPress: () => resolve("append") },
            {
              text: "Replace All",
              style: "destructive",
              onPress: () => resolve("replace"),
            },
          ]
        );
      });

      const { imported, skipped } = await importCsv(content, { replaceAll: mode === "replace" });

      const skippedLines = skipped
        .slice(0, 5)
        .map((s) => `• Row ${s.row}: ${s.reason}`)
        .join("\n");
      const more = skipped.length > 5 ? `\n• …and ${skipped.length - 5} more` : "";
      const msg =
        skipped.length > 0
          ? `Imported ${imported} transaction${imported !== 1 ? "s" : ""}.\n\n${skipped.length} row${skipped.length !== 1 ? "s" : ""} skipped:\n${skippedLines}${more}`
          : `Successfully imported ${imported} transaction${imported !== 1 ? "s" : ""}.`;

      Alert.alert("Import Complete", msg);
    } catch (e: any) {
      const msg = e?.message ?? "";
      if (msg === "cancel") return;
      if (msg.toLowerCase().includes("cancel") || msg.toLowerCase().includes("dismiss")) return;
      Alert.alert("Import Failed", msg || "Could not read the file.");
    } finally {
      setImporting(false);
    }
  }

  async function handleShareReport(periodKey: ReportPeriodKey) {
    setShowReportPicker(false);
    setSharingReport(true);
    try {
      await generateAndShareReport(periodKey);
    } catch (e: any) {
      if (e?.message === "rebuild_required") {
        Alert.alert(
          "Rebuild required",
          "Run `eas build --profile development --platform android` to enable report sharing.",
        );
      } else {
        Alert.alert("Report failed", "Could not generate the report.");
      }
    } finally {
      setSharingReport(false);
    }
  }

  return (
    <SafeAreaView edges={["top"]} className="flex-1 bg-gray-50 dark:bg-gray-950">
      <ScrollView className="flex-1" contentContainerClassName="p-4 gap-4">
        <Text className="text-gray-900 dark:text-gray-100 text-2xl font-bold mb-2">Settings</Text>

        {/* Appearance */}
        <View className="bg-white dark:bg-gray-900 rounded-2xl p-4 border border-gray-100 dark:border-gray-800 gap-3">
          <View className="flex-row items-center gap-2">
            <View className="w-10 h-10 rounded-full items-center justify-center bg-amber-50 dark:bg-amber-900/30">
              <Ionicons name="color-palette-outline" size={20} color="#f59e0b" />
            </View>
            <View>
              <Text className="text-gray-800 dark:text-gray-200 font-semibold">Appearance</Text>
              <Text className="text-gray-500 dark:text-gray-400 text-xs mt-0.5">Choose your preferred theme</Text>
            </View>
          </View>
          <View className="flex-row bg-gray-100 dark:bg-gray-800 rounded-2xl p-1 gap-1">
            {(["light", "system", "dark"] as AppColorScheme[]).map((key) => {
              const icons: Record<AppColorScheme, keyof typeof Ionicons.glyphMap> = {
                light: "sunny-outline",
                system: "phone-portrait-outline",
                dark: "moon-outline",
              };
              const labels: Record<AppColorScheme, string> = {
                light: "Light",
                system: "Auto",
                dark: "Dark",
              };
              const active = themeChoice === key;
              return (
                <TouchableOpacity
                  key={key}
                  onPress={() => handleTheme(key)}
                  className={`flex-1 py-2.5 rounded-xl items-center gap-1 ${
                    active ? "bg-brand-600" : ""
                  }`}
                  activeOpacity={0.7}
                >
                  <Ionicons
                    name={icons[key]}
                    size={16}
                    color={active ? "#ffffff" : "#6b7280"}
                  />
                  <Text className={`text-xs font-semibold ${
                    active ? "text-white" : "text-gray-500 dark:text-gray-400"
                  }`}>
                    {labels[key]}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Data menu items */}
        {MENU.map((item) => (
          <TouchableOpacity
            key={item.title}
            className="bg-white dark:bg-gray-900 rounded-2xl p-4 flex-row items-center gap-3 border border-gray-100 dark:border-gray-800"
            onPress={() => router.push(item.route)}
            activeOpacity={0.7}
          >
            <View
              className="w-10 h-10 rounded-full items-center justify-center"
              style={{ backgroundColor: item.iconBg }}
            >
              <Ionicons name={item.icon} size={20} color={item.iconColor} />
            </View>
            <View className="flex-1">
              <Text className="text-gray-800 dark:text-gray-200 font-semibold">{item.title}</Text>
              <Text className="text-gray-500 dark:text-gray-400 text-xs mt-0.5">{item.sub}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color="#9ca3af" />
          </TouchableOpacity>
        ))}

        {/* Pay Cycle */}
        <View className="bg-white dark:bg-gray-900 rounded-2xl p-4 border border-gray-100 dark:border-gray-800 gap-4">
          <View className="flex-row items-center gap-3">
            <View className="w-10 h-10 rounded-full items-center justify-center bg-emerald-50 dark:bg-emerald-900/30">
              <Ionicons name="calendar-outline" size={20} color="#10b981" />
            </View>
            <View className="flex-1">
              <Text className="text-gray-800 dark:text-gray-200 font-semibold">Pay Cycle</Text>
              <Text className="text-gray-500 dark:text-gray-400 text-xs mt-0.5">
                Track spending from salary to salary
              </Text>
            </View>
          </View>

          {cycleStart && (
            <View className="bg-gray-50 dark:bg-gray-800 rounded-xl p-3 gap-2.5">
              {/* Start row */}
              <View className="flex-row items-center justify-between">
                <Text className="text-gray-500 dark:text-gray-400 text-xs font-medium">Starts</Text>
                <TouchableOpacity
                  onPress={() => openDatePicker("start")}
                  activeOpacity={0.7}
                  className="flex-row items-center gap-1.5"
                >
                  <Text className="text-gray-800 dark:text-gray-200 text-sm font-semibold">
                    {formatCycleDate(cycleStart)}
                  </Text>
                  <Ionicons name="pencil-outline" size={13} color="#9ca3af" />
                </TouchableOpacity>
              </View>
              <View className="h-px bg-gray-200 dark:bg-gray-700" />
              {/* End row */}
              <View className="flex-row items-center justify-between">
                <Text className="text-gray-500 dark:text-gray-400 text-xs font-medium">Ends</Text>
                {cycleEnd ? (
                  <View className="flex-row items-center gap-2">
                    <TouchableOpacity
                      onPress={() => openDatePicker("end")}
                      activeOpacity={0.7}
                      className="flex-row items-center gap-1.5"
                    >
                      <Text className="text-gray-800 dark:text-gray-200 text-sm font-semibold">
                        {formatCycleDate(cycleEnd)}
                      </Text>
                      <Ionicons name="pencil-outline" size={13} color="#9ca3af" />
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => setCycleEnd(null)} hitSlop={8} activeOpacity={0.7}>
                      <Ionicons name="close-circle" size={16} color="#9ca3af" />
                    </TouchableOpacity>
                  </View>
                ) : (
                  <TouchableOpacity onPress={() => openDatePicker("end")} activeOpacity={0.7}>
                    <Text className="text-gray-400 dark:text-gray-500 text-sm">Open-ended · Set →</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          )}

          {showDatePicker && (
            <DateTimePicker
              value={pickerDate}
              mode="date"
              display="default"
              onChange={onDateChange}
            />
          )}

          {cycleStart ? (
            <View className="flex-row gap-2">
              <TouchableOpacity
                onPress={startCycleToday}
                activeOpacity={0.7}
                className="flex-1 bg-brand-600 rounded-xl py-3 items-center"
              >
                <Text className="text-white font-semibold text-sm">New cycle today</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() =>
                  Alert.alert(
                    "Disable cycle tracking",
                    "This will remove the Cycle filter and clear all cycle dates. You can start a new cycle at any time.",
                    [
                      { text: "Cancel", style: "cancel" },
                      {
                        text: "Disable",
                        style: "destructive",
                        onPress: clearCycle,
                      },
                    ],
                  )
                }
                activeOpacity={0.7}
                className="flex-1 rounded-xl py-3 items-center border border-red-300 dark:border-red-800"
              >
                <Text className="text-red-500 font-semibold text-sm">Disable cycle</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity
              onPress={startCycleToday}
              activeOpacity={0.7}
              className="bg-brand-600 rounded-xl py-3 items-center"
            >
              <Text className="text-white font-semibold text-sm">Start cycle from today</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Reminders */}
        <View className="bg-white dark:bg-gray-900 rounded-2xl p-4 border border-gray-100 dark:border-gray-800 gap-4">
          <View className="flex-row items-center gap-3">
            <View className="w-10 h-10 rounded-full items-center justify-center bg-orange-50 dark:bg-orange-900/30">
              <Ionicons name="notifications-outline" size={20} color="#f97316" />
            </View>
            <View className="flex-1">
              <Text className="text-gray-800 dark:text-gray-200 font-semibold">Daily Reminder</Text>
              <Text className="text-gray-500 dark:text-gray-400 text-xs mt-0.5">
                Remind me to log expenses
              </Text>
            </View>
            <Switch
              value={reminder.enabled}
              onValueChange={handleReminderToggle}
              trackColor={{ false: "#e5e7eb", true: "#f9731666" }}
              thumbColor={reminder.enabled ? "#f97316" : "#9ca3af"}
            />
          </View>

          {reminder.enabled && (
            <View className="gap-2">
              <Text className="text-gray-500 dark:text-gray-400 text-xs font-medium px-1">
                Remind me at
              </Text>
              <View className="flex-row flex-wrap gap-2">
                {TIME_PRESETS.map((preset) => {
                  const active = reminder.hour === preset.hour && reminder.minute === preset.minute;
                  return (
                    <TouchableOpacity
                      key={preset.label}
                      onPress={() => handleReminderTime(preset.hour, preset.minute)}
                      activeOpacity={0.7}
                      className={`px-4 py-2 rounded-full ${active ? "bg-orange-500" : "bg-gray-100 dark:bg-gray-800"}`}
                    >
                      <Text className={`text-sm font-semibold ${active ? "text-white" : "text-gray-600 dark:text-gray-400"}`}>
                        {preset.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}

                {reminder.customTimes.map((t, i) => {
                  const active = reminder.hour === t.hour && reminder.minute === t.minute;
                  const h = t.hour % 12 || 12;
                  const label = `${h}:${String(t.minute).padStart(2, "0")} ${t.hour < 12 ? "AM" : "PM"}`;
                  return (
                    <View
                      key={i}
                      className={`flex-row items-center rounded-full ${active ? "bg-orange-500" : "bg-gray-100 dark:bg-gray-800"}`}
                    >
                      <TouchableOpacity
                        onPress={() => handleReminderTime(t.hour, t.minute)}
                        activeOpacity={0.7}
                        className="pl-4 py-2"
                      >
                        <Text className={`text-sm font-semibold ${active ? "text-white" : "text-gray-600 dark:text-gray-400"}`}>
                          {label}
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => handleDeleteCustomTime(i)}
                        activeOpacity={0.7}
                        className="pl-1.5 pr-3 py-2"
                      >
                        <Ionicons name="close-circle" size={15} color={active ? "#ffffff99" : "#9ca3af"} />
                      </TouchableOpacity>
                    </View>
                  );
                })}

                <TouchableOpacity
                    onPress={openTimePicker}
                    activeOpacity={0.7}
                    disabled={reminder.customTimes.length >= 5}
                    className={`px-4 py-2 rounded-full flex-row items-center gap-1 bg-gray-100 dark:bg-gray-800 ${reminder.customTimes.length >= 5 ? "opacity-40" : ""}`}
                  >
                    <Ionicons name="add" size={14} color="#6b7280" />
                    <Text className="text-sm font-semibold text-gray-600 dark:text-gray-400">
                      {reminder.customTimes.length >= 5 ? "Limit reached" : "Custom"}
                    </Text>
                  </TouchableOpacity>
              </View>

              {showTimePicker && (
                <DateTimePicker
                  value={timePickerDate}
                  mode="time"
                  display="default"
                  is24Hour={false}
                  onChange={onTimeChange}
                />
              )}

            </View>
          )}
        </View>

        {/* Backup */}
        <TouchableOpacity
          className="bg-white dark:bg-gray-900 rounded-2xl p-4 flex-row items-center gap-3 border border-gray-100 dark:border-gray-800"
          onPress={handleBackup}
          disabled={backingUp}
          activeOpacity={0.7}
        >
          <View className="w-10 h-10 rounded-full items-center justify-center bg-blue-50 dark:bg-blue-900/30">
            <Ionicons name="download-outline" size={20} color="#3b82f6" />
          </View>
          <View className="flex-1">
            <Text className="text-gray-800 dark:text-gray-200 font-semibold">
              {backingUp ? "Creating…" : "Create Backup"}
            </Text>
            <Text className="text-gray-500 dark:text-gray-400 text-xs mt-0.5">
              Save all transactions as a CSV to your phone storage
            </Text>
          </View>
          {!backingUp && <Ionicons name="chevron-forward" size={18} color="#9ca3af" />}
        </TouchableOpacity>

        {/* Import */}
        <TouchableOpacity
          className="bg-white dark:bg-gray-900 rounded-2xl p-4 flex-row items-center gap-3 border border-gray-100 dark:border-gray-800"
          onPress={handleImport}
          disabled={importing}
          activeOpacity={0.7}
        >
          <View className="w-10 h-10 rounded-full items-center justify-center bg-indigo-50 dark:bg-indigo-900/30">
            <Ionicons name="cloud-upload-outline" size={20} color="#6366f1" />
          </View>
          <View className="flex-1">
            <Text className="text-gray-800 dark:text-gray-200 font-semibold">
              {importing ? "Importing…" : "Import from CSV"}
            </Text>
            <Text className="text-gray-500 dark:text-gray-400 text-xs mt-0.5">
              Restore transactions from a backup file
            </Text>
          </View>
          {!importing && <Ionicons name="chevron-forward" size={18} color="#9ca3af" />}
        </TouchableOpacity>

        {/* Share Report */}
        <TouchableOpacity
          className="bg-white dark:bg-gray-900 rounded-2xl p-4 flex-row items-center gap-3 border border-gray-100 dark:border-gray-800"
          onPress={() => setShowReportPicker(true)}
          disabled={sharingReport}
          activeOpacity={0.7}
        >
          <View className="w-10 h-10 rounded-full items-center justify-center bg-violet-50 dark:bg-violet-900/30">
            <Ionicons name="document-text-outline" size={20} color="#8b5cf6" />
          </View>
          <View className="flex-1">
            <Text className="text-gray-800 dark:text-gray-200 font-semibold">
              {sharingReport ? "Generating…" : "Share Report"}
            </Text>
            <Text className="text-gray-500 dark:text-gray-400 text-xs mt-0.5">
              Generate and share your spend analysis as a PDF
            </Text>
          </View>
          {!sharingReport && <Ionicons name="chevron-forward" size={18} color="#9ca3af" />}
        </TouchableOpacity>

        {/* Lock now */}
        <TouchableOpacity
          className="bg-white dark:bg-gray-900 rounded-2xl p-4 flex-row items-center gap-3 border border-gray-100 dark:border-gray-800"
          onPress={lock}
          activeOpacity={0.7}
        >
          <View className="w-10 h-10 rounded-full items-center justify-center bg-red-50 dark:bg-red-900/30">
            <Ionicons name="lock-closed-outline" size={20} color="#ef4444" />
          </View>
          <View className="flex-1">
            <Text className="text-gray-800 dark:text-gray-200 font-semibold">Lock App</Text>
            <Text className="text-gray-500 dark:text-gray-400 text-xs mt-0.5">
              Lock immediately and require biometric/PIN
            </Text>
          </View>
        </TouchableOpacity>

        {/* About */}
        <TouchableOpacity
          className="bg-white dark:bg-gray-900 rounded-2xl p-4 flex-row items-center gap-3 border border-gray-100 dark:border-gray-800"
          onPress={() => setShowAbout(true)}
          activeOpacity={0.7}
        >
          <View className="w-10 h-10 rounded-full items-center justify-center bg-gray-100 dark:bg-gray-800">
            <Ionicons name="information-circle-outline" size={20} color="#64748b" />
          </View>
          <View className="flex-1">
            <Text className="text-gray-800 dark:text-gray-200 font-semibold">About</Text>
            <Text className="text-gray-500 dark:text-gray-400 text-xs mt-0.5">
              {aboutSubtitle}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color="#9ca3af" />
        </TouchableOpacity>
      </ScrollView>

      {/* Period picker modal */}
      <Modal visible={showReportPicker} transparent animationType="slide" onRequestClose={() => setShowReportPicker(false)}>
        <TouchableWithoutFeedback onPress={() => setShowReportPicker(false)}>
          <View className="flex-1 bg-black/50 justify-end">
            <TouchableWithoutFeedback>
              <View className="bg-white dark:bg-gray-900 rounded-t-3xl px-4 pt-4" style={{ paddingBottom: Math.max(insets.bottom, 24) }}>
                <View className="w-10 h-1 rounded-full bg-gray-300 dark:bg-gray-700 self-center mb-4" />
                <Text className="text-gray-900 dark:text-gray-100 font-bold text-base mb-1">
                  Select Report Period
                </Text>
                <Text className="text-gray-500 dark:text-gray-400 text-xs mb-4">
                  A PDF will be generated and shared via the system share sheet.
                </Text>
                {REPORT_PERIODS.map((p) => (
                  <TouchableOpacity
                    key={p.key}
                    onPress={() => handleShareReport(p.key)}
                    activeOpacity={0.7}
                    className="flex-row items-center gap-3 py-3.5 border-b border-gray-100 dark:border-gray-800"
                  >
                    <View className="w-8 h-8 rounded-full bg-violet-50 dark:bg-violet-900/20 items-center justify-center">
                      <Ionicons name="document-text-outline" size={16} color="#8b5cf6" />
                    </View>
                    <Text className="text-gray-800 dark:text-gray-200 font-medium flex-1" style={{ lineHeight: 20 }}>
                      {p.label}
                    </Text>
                    <Ionicons name="chevron-forward" size={16} color="#9ca3af" />
                  </TouchableOpacity>
                ))}
              </View>
            </TouchableWithoutFeedback>
          </View>
        </TouchableWithoutFeedback>
      </Modal>

      <AboutSheet visible={showAbout} info={appInfo} onClose={() => setShowAbout(false)} />
    </SafeAreaView>
  );
}
