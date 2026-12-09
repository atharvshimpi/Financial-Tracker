import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Modal,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useColorScheme } from "nativewind";
import { applyOtaUpdate, type AppUpdateInfo } from "@/lib/appUpdater";

type Props = {
  update: AppUpdateInfo | null;
  onDismiss: () => void;
};

export function UpdateModal({ update, onDismiss }: Props) {
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    setDownloading(false);
  }, [update]);

  if (!update) return null;

  const isNative = update.kind === "native";

  async function handlePrimary() {
    if (!update) return;
    if (update.kind === "native") {
      try {
        await Linking.openURL(update.downloadUrl);
        onDismiss();
      } catch {
        setError("Could not open the download link.");
      }
      return;
    }

    setDownloading(true);
    setError(null);
    try {
      await applyOtaUpdate();
    } catch {
      setError("Could not download the update. Check your connection and try again.");
      setDownloading(false);
    }
  }

  return (
    <Modal
      visible={Boolean(update)}
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!downloading) onDismiss();
      }}
    >
      <View className="flex-1 bg-black/50 items-center justify-center px-6">
        <View
          className="w-full max-w-sm rounded-3xl p-6 gap-4"
          style={{ backgroundColor: isDark ? "#111827" : "#ffffff" }}
        >
          <View className="flex-row items-center gap-3">
            <View className="w-11 h-11 rounded-full bg-brand-50 dark:bg-brand-900/30 items-center justify-center">
              <Ionicons
                name="cloud-download-outline"
                size={22}
                color={isDark ? "#4ade80" : "#15803d"}
              />
            </View>
            <View className="flex-1">
              <Text className="text-gray-900 dark:text-gray-100 text-lg font-bold">
                {isNative ? "Update Available" : "Update Ready"}
              </Text>
              {isNative && (
                <View className="self-start bg-brand-50 dark:bg-brand-900/30 rounded-full px-2.5 py-0.5 mt-1">
                  <Text className="text-brand-700 dark:text-brand-400 text-xs font-semibold">
                    v{update.latestVersion}
                  </Text>
                </View>
              )}
            </View>
          </View>

          {isNative ? (
            <ScrollView style={{ maxHeight: 160 }} showsVerticalScrollIndicator={false}>
              <Text className="text-gray-600 dark:text-gray-300 text-sm leading-relaxed">
                {update.releaseNotes ||
                  "A new version of Financial Tracker is ready to download."}
              </Text>
            </ScrollView>
          ) : (
            <Text className="text-gray-600 dark:text-gray-300 text-sm leading-relaxed">
              A new update with fixes and improvements is available. The app will restart to apply it.
            </Text>
          )}

          {error && (
            <Text className="text-red-500 dark:text-red-400 text-xs">
              {error}
            </Text>
          )}

          <View className="gap-2 pt-1">
            <TouchableOpacity
              onPress={handlePrimary}
              disabled={downloading}
              activeOpacity={0.85}
              className="bg-brand-600 rounded-2xl py-3.5 items-center justify-center flex-row gap-2"
            >
              {downloading && <ActivityIndicator size="small" color="#ffffff" />}
              <Text className="text-white font-bold text-base">
                {isNative
                  ? "Download Update"
                  : downloading
                    ? "Downloading…"
                    : "Update & Restart"}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={onDismiss}
              disabled={downloading}
              activeOpacity={0.7}
              className="py-2.5 items-center rounded-2xl"
            >
              <Text
                className={`text-sm font-semibold ${
                  downloading
                    ? "text-gray-300 dark:text-gray-600"
                    : "text-gray-500 dark:text-gray-400"
                }`}
              >
                Later
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}
