import { useCallback, useEffect, useRef, useState } from "react";
import { View, Text, TouchableOpacity } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useBiometricLock } from "@/hooks/use-biometric-lock";

export default function LockScreen() {
  const { authenticate } = useBiometricLock();
  const [authFailed, setAuthFailed] = useState(false);
  const authenticatingRef = useRef(false);

  const handleAuth = useCallback(async () => {
    if (authenticatingRef.current) return;
    authenticatingRef.current = true;
    try {
      setAuthFailed(false);
      const success = await authenticate();
      if (!success) setAuthFailed(true);
    } finally {
      authenticatingRef.current = false;
    }
  }, [authenticate]);

  useEffect(() => {
    handleAuth();
  }, [handleAuth]);

  return (
    <View className="flex-1 items-center justify-center bg-brand-700 gap-8 px-8">
      <View className="items-center gap-3">
        <View className="w-20 h-20 rounded-full bg-white/20 items-center justify-center">
          <Ionicons name="wallet-outline" size={40} color="#ffffff" />
        </View>
        <Text className="text-white text-2xl font-bold">Financial Tracker</Text>
        <Text className="text-brand-100 text-sm text-center">
          Your finances, private and secure
        </Text>
      </View>

      <TouchableOpacity
        onPress={handleAuth}
        className="bg-white dark:bg-gray-900 rounded-2xl px-8 py-6 items-center gap-3"
        activeOpacity={0.8}
      >
        <Ionicons
          name={authFailed ? "lock-closed" : "finger-print"}
          size={36}
          color="#15803d"
        />
        <Text className="text-brand-700 dark:text-brand-400 font-semibold text-base" numberOfLines={1} style={{ paddingRight: 4 }}>
          {authFailed ? "Try Again" : "Tap to Unlock"}
        </Text>
      </TouchableOpacity>

      {authFailed && (
        <Text className="text-amber-200 text-xs text-center">
          Authentication failed. Tap above to try again.
        </Text>
      )}

      {!authFailed && (
        <Text className="text-brand-100 text-xs text-center">
          Uses your fingerprint, face, or device PIN
        </Text>
      )}
    </View>
  );
}
