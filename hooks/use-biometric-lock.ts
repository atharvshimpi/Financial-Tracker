import { useCallback } from "react";
import * as LocalAuthentication from "expo-local-authentication";
import { useAppStore } from "@/stores/lock-store";

export type BiometricStatus =
  | "available"    // fingerprint / face enrolled
  | "pin_only"     // device PIN/pattern set but no biometrics
  | "none";        // no screen lock at all

export async function getDeviceSecurityStatus(): Promise<BiometricStatus> {
  const hasHardware = await LocalAuthentication.hasHardwareAsync();
  const isEnrolled = await LocalAuthentication.isEnrolledAsync();

  if (hasHardware && isEnrolled) return "available";

  // Check if device at least has a PIN/pattern lock
  const level = await LocalAuthentication.getEnrolledLevelAsync();
  if (level !== LocalAuthentication.SecurityLevel.NONE) return "pin_only";

  return "none";
}

export function useBiometricLock() {
  const unlock = useAppStore((s) => s.unlock);

  const authenticate = useCallback(async (): Promise<boolean> => {
    const status = await getDeviceSecurityStatus();

    if (status === "none") {
      // No device security at all — allow through (data is still sandboxed by Android)
      unlock();
      return true;
    }

    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: "Unlock Financial Tracker",
      fallbackLabel: "Use PIN",
      disableDeviceFallback: false,
      cancelLabel: "Cancel",
    });

    if (result.success) {
      unlock();
      return true;
    }

    return false;
  }, [unlock]);

  return { authenticate };
}
