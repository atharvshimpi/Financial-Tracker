import { Alert, Linking, Modal, Text, TouchableOpacity, TouchableWithoutFeedback, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { getReleasesPageUrl, type AppBuildInfo } from "@/lib/appUpdater";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function formatUpdateDate(d: Date): string {
  const h24 = d.getHours();
  const h = h24 % 12 || 12;
  const min = String(d.getMinutes()).padStart(2, "0");
  const ampm = h24 < 12 ? "AM" : "PM";
  return `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()} · ${h}:${min} ${ampm}`;
}

type Props = {
  visible: boolean;
  info: AppBuildInfo;
  onClose: () => void;
};

type DetailRow = {
  label: string;
  value: string;
  highlight?: boolean;
};

export function AboutSheet({ visible, info, onClose }: Props) {
  const insets = useSafeAreaInsets();

  const updateLabel =
    info.updateSource === "ota"
      ? info.updateIdShort
        ? `OTA (${info.updateIdShort})`
        : "OTA"
      : info.updateSource === "embedded"
        ? "Bundled"
        : "Development";

  const rows: DetailRow[] = [
    { label: "Version", value: `v${info.version}` },
    ...(info.buildNumber ? [{ label: "Build", value: info.buildNumber }] : []),
    { label: "Update", value: updateLabel, highlight: info.updateSource === "ota" },
    ...(info.updatedAt ? [{ label: "Updated", value: formatUpdateDate(info.updatedAt) }] : []),
    ...(info.channel ? [{ label: "Channel", value: info.channel }] : []),
  ];

  async function handleOpenReleases() {
    try {
      await Linking.openURL(getReleasesPageUrl());
    } catch {
      Alert.alert("Could not open link", "Unable to open the GitHub Releases page.");
    }
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <TouchableWithoutFeedback onPress={onClose}>
        <View className="flex-1 bg-black/50 justify-end">
          <TouchableWithoutFeedback>
            <View
              className="bg-white dark:bg-gray-900 rounded-t-3xl px-5 pt-4 gap-4"
              style={{ paddingBottom: Math.max(insets.bottom, 24) }}
            >
              <View className="w-10 h-1 rounded-full bg-gray-300 dark:bg-gray-700 self-center" />

              <View className="flex-row items-center gap-3.5 pt-1">
                <View className="w-12 h-12 rounded-2xl bg-brand-600 items-center justify-center">
                  <Ionicons name="wallet-outline" size={24} color="#ffffff" />
                </View>
                <View className="flex-1">
                  <Text className="text-gray-900 dark:text-gray-100 font-bold text-lg">
                    {info.appName}
                  </Text>
                  <Text className="text-gray-500 dark:text-gray-400 text-xs mt-0.5">
                    Personal finance · Stored locally on device
                  </Text>
                </View>
              </View>

              <View className="bg-gray-50 dark:bg-gray-800 rounded-2xl px-4 py-1">
                {rows.map((row, index) => (
                  <View key={row.label}>
                    {index > 0 && <View className="h-px bg-gray-200 dark:bg-gray-700" />}
                    <View className="flex-row items-center justify-between py-3">
                      <Text className="text-gray-500 dark:text-gray-400 text-xs font-medium">
                        {row.label}
                      </Text>
                      <Text
                        className={`text-sm font-semibold ${
                          row.highlight
                            ? "text-brand-600 dark:text-brand-400"
                            : "text-gray-800 dark:text-gray-200"
                        }`}
                      >
                        {row.value}
                      </Text>
                    </View>
                  </View>
                ))}
              </View>

              <TouchableOpacity
                onPress={handleOpenReleases}
                activeOpacity={0.7}
                className="bg-gray-50 dark:bg-gray-800 rounded-2xl px-4 py-3.5 flex-row items-center gap-3"
              >
                <Ionicons name="logo-github" size={18} color="#6b7280" />
                <Text className="text-gray-800 dark:text-gray-200 text-sm font-semibold flex-1">
                  Releases & Changelog
                </Text>
                <Ionicons name="open-outline" size={16} color="#9ca3af" />
              </TouchableOpacity>

              <TouchableOpacity
                onPress={onClose}
                activeOpacity={0.7}
                className="bg-gray-100 dark:bg-gray-800 rounded-2xl py-3 items-center"
              >
                <Text className="text-gray-700 dark:text-gray-300 text-sm font-semibold">
                  Close
                </Text>
              </TouchableOpacity>
            </View>
          </TouchableWithoutFeedback>
        </View>
      </TouchableWithoutFeedback>
    </Modal>
  );
}
