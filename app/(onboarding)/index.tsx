import { useEffect, useState } from "react";
import { View, Text, TouchableOpacity, ScrollView, Linking } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import {
  getDeviceSecurityStatus,
  useBiometricLock,
  type BiometricStatus,
} from "@/hooks/use-biometric-lock";
import { useAppStore } from "@/stores/lock-store";

type Feature = {
  icon: keyof typeof Ionicons.glyphMap;
  iconColor: string;
  iconBg: string;
  title: string;
  desc: string;
};

const FEATURES: Feature[] = [
  {
    icon: "mic-outline",
    iconColor: "#8b5cf6",
    iconBg: "#8b5cf622",
    title: "Text & Voice Entry",
    desc: "Log expenses by typing or speaking naturally",
  },
  {
    icon: "bar-chart-outline",
    iconColor: "#0ea5e9",
    iconBg: "#0ea5e922",
    title: "Smart Dashboard",
    desc: "Filter, search, and analyse your spending",
  },
  {
    icon: "pricetag-outline",
    iconColor: "#f59e0b",
    iconBg: "#f59e0b22",
    title: "Categories & Tags",
    desc: "Organise transactions exactly how you want",
  },
];

type SecurityInfo = {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  desc: string;
  warn: boolean;
};

const SECURITY_INFO: Record<BiometricStatus, SecurityInfo> = {
  available: {
    icon: "finger-print",
    title: "Biometric lock ready",
    desc: "The app will lock with your fingerprint or face each time you open it.",
    warn: false,
  },
  pin_only: {
    icon: "keypad-outline",
    title: "PIN lock ready",
    desc: "The app will lock with your device PIN or pattern each time you open it.",
    warn: false,
  },
  none: {
    icon: "warning-outline",
    title: "No screen lock detected",
    desc: "Your device has no PIN or fingerprint set up. Anyone who picks up your phone can open this app. We recommend setting a screen lock in Android Settings.",
    warn: true,
  },
};

export default function OnboardingScreen() {
  const [securityStatus, setSecurityStatus] = useState<BiometricStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const markOnboarded = useAppStore((s) => s.markOnboarded);
  const { authenticate } = useBiometricLock();

  useEffect(() => {
    getDeviceSecurityStatus().then(setSecurityStatus);
  }, []);

  async function handleGetStarted() {
    setLoading(true);
    try {
      const success = await authenticate();
      if (success) {
        await markOnboarded();
        router.replace("/(tabs)");
      }
    } finally {
      setLoading(false);
    }
  }

  const security = securityStatus ? SECURITY_INFO[securityStatus] : null;

  return (
    <SafeAreaView className="flex-1 bg-white dark:bg-gray-950">
      <ScrollView
        className="flex-1"
        contentContainerClassName="px-6 pt-10 pb-8 gap-8"
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View className="items-center gap-3">
          <View className="w-20 h-20 rounded-3xl bg-brand-600 items-center justify-center">
            <Ionicons name="trending-up" size={40} color="#ffffff" />
          </View>
          <Text className="text-gray-900 dark:text-gray-100 text-3xl font-bold text-center">
            Financial Tracker
          </Text>
          <Text className="text-gray-500 dark:text-gray-400 text-center text-base leading-relaxed">
            Your personal finance journal.{"\n"}Private, offline, and always on your device.
          </Text>
        </View>

        {/* Feature highlights */}
        <View className="gap-3">
          {FEATURES.map((f) => (
            <View
              key={f.title}
              className="flex-row items-center gap-4 bg-gray-50 dark:bg-gray-900 rounded-2xl p-4"
            >
              <View
                className="w-11 h-11 rounded-full items-center justify-center"
                style={{ backgroundColor: f.iconBg }}
              >
                <Ionicons name={f.icon} size={22} color={f.iconColor} />
              </View>
              <View className="flex-1">
                <Text className="text-gray-800 dark:text-gray-200 font-semibold">{f.title}</Text>
                <Text className="text-gray-500 dark:text-gray-400 text-sm mt-0.5">{f.desc}</Text>
              </View>
            </View>
          ))}
        </View>

        {/* Privacy callout */}
        <View className="bg-brand-50 dark:bg-gray-900 border border-brand-100 dark:border-gray-700 rounded-2xl p-4 flex-row items-center gap-3">
          <View className="w-11 h-11 rounded-full bg-brand-100 dark:bg-brand-900/30 items-center justify-center">
            <Ionicons name="shield-checkmark-outline" size={22} color="#15803d" />
          </View>
          <View className="flex-1">
            <Text className="text-brand-700 dark:text-brand-400 font-semibold">100% private</Text>
            <Text className="text-brand-600 dark:text-brand-400 text-sm mt-0.5">
              No accounts, no cloud, no internet. Your data never leaves this phone.
            </Text>
          </View>
        </View>

        {/* Security status */}
        {security && (
          <View
            className={`rounded-2xl p-4 flex-row items-center gap-3 ${
              security.warn
                ? "bg-amber-50 dark:bg-amber-950 border border-amber-200 dark:border-amber-800"
                : "bg-green-50 dark:bg-green-950 border border-green-200 dark:border-green-800"
            }`}
          >
            <View
              className="w-11 h-11 rounded-full items-center justify-center"
              style={{ backgroundColor: security.warn ? "#fef3c722" : "#dcfce7" }}
            >
              <Ionicons
                name={security.icon}
                size={22}
                color={security.warn ? "#d97706" : "#15803d"}
              />
            </View>
            <View className="flex-1">
              <Text
                className={`font-semibold ${security.warn ? "text-amber-800 dark:text-amber-400" : "text-green-800 dark:text-green-400"}`}
              >
                {security.title}
              </Text>
              <Text
                className={`text-sm mt-0.5 ${security.warn ? "text-amber-700 dark:text-amber-300" : "text-green-700 dark:text-green-300"}`}
              >
                {security.desc}
              </Text>
              {security.warn && (
                <TouchableOpacity
                  className="mt-2"
                  onPress={() => Linking.openSettings()}
                >
                  <Text className="text-amber-700 dark:text-amber-400 font-semibold text-sm underline">
                    Open Android Settings →
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        )}

        {/* CTA */}
        <TouchableOpacity
          onPress={handleGetStarted}
          disabled={loading || securityStatus === null}
          className="bg-brand-600 rounded-2xl py-4 items-center"
          activeOpacity={0.85}
        >
          <Text className="text-white text-lg font-bold">
            {loading ? "Setting up…" : "Get Started"}
          </Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}
