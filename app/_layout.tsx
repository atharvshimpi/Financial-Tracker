import "../global.css";

import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Text, View, type AppStateStatus } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { Stack, router, useRootNavigationState } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useMigrations } from "drizzle-orm/expo-sqlite/migrator";
import { useColorScheme } from "nativewind";
import { db } from "@/db";
import migrations from "@/drizzle/migrations";
import { runDatabaseBootstrap } from "@/db/seed";
import { useAppStore } from "@/stores/lock-store";
import { useCycleStore } from "@/stores/settings-store";
import { useNotificationsStore } from "@/stores/notifications-store";
import { loadSavedColorScheme } from "@/lib/theme";
import { setupNotificationChannel, setupNotificationHandler } from "@/lib/notifications";
import { checkAndCreateDueNotifications } from "@/db/queries";
import { checkForAppUpdate, type AppUpdateInfo } from "@/lib/appUpdater";
import { UpdateModal } from "@/components/UpdateModal";

const UPDATE_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

export const unstable_settings = {
  anchor: "(tabs)",
};

export default function RootLayout() {
  const { success: migrationsRan, error } = useMigrations(db, migrations);
  const isOnboarded = useAppStore((s) => s.isOnboarded);
  const isLocked = useAppStore((s) => s.isLocked);
  const lock = useAppStore((s) => s.lock);
  const checkOnboardingStatus = useAppStore((s) => s.checkOnboardingStatus);
  const loadCycleSettings = useCycleStore((s) => s.loadCycleSettings);
  const refreshUnreadCount = useNotificationsStore((s) => s.refreshUnreadCount);
  const setMigrationsReady = useNotificationsStore((s) => s.setMigrationsReady);
  const navState = useRootNavigationState();
  const [navReady, setNavReady] = useState(false);
  const [dbReady, setDbReady] = useState(false);
  const [dbError, setDbError] = useState<string | null>(null);
  const [availableUpdate, setAvailableUpdate] = useState<AppUpdateInfo | null>(null);
  const appState = useRef<AppStateStatus>(AppState.currentState);
  const backgroundedAt = useRef<number | null>(null);
  const lastUpdateCheckRef = useRef(0);
  const updateDismissedRef = useRef(false);
  const { colorScheme, setColorScheme } = useColorScheme();

  const isDark = colorScheme === "dark";
  const headerBg    = isDark ? "#111827" : "#ffffff";
  const headerTitle = isDark ? "#f9fafb" : "#111827";
  const headerTint  = isDark ? "#4ade80" : "#15803d";

  // Restore saved color scheme preference on mount
  useEffect(() => {
    loadSavedColorScheme().then(setColorScheme);
  }, [setColorScheme]);

  // Check if user has gone through onboarding before
  useEffect(() => {
    checkOnboardingStatus();
  }, [checkOnboardingStatus]);

  // Load persisted pay cycle settings
  useEffect(() => { loadCycleSettings(); }, [loadCycleSettings]);

  // Seed default categories once migrations complete, then enable notifications
  useEffect(() => {
    if (migrationsRan) {
      runDatabaseBootstrap()
        .then(() => {
          setMigrationsReady(); // unlock notification queries
          setDbReady(true);
          return checkAndCreateDueNotifications().then(() => refreshUnreadCount());
        })
        .catch((e) => {
          console.error("DB bootstrap error:", e);
          setDbError(e instanceof Error ? e.message : "Failed to initialize database.");
        });
    }
  }, [migrationsRan, setMigrationsReady, refreshUnreadCount]);

  // Set up Android notification channel and foreground handler once on startup
  useEffect(() => { setupNotificationHandler(); setupNotificationChannel(); }, []);

  const runUpdateCheck = useCallback(async () => {
    if (updateDismissedRef.current) return;
    const now = Date.now();
    if (now - lastUpdateCheckRef.current < UPDATE_CHECK_INTERVAL_MS) return;
    lastUpdateCheckRef.current = now;
    const update = await checkForAppUpdate();
    if (update && !updateDismissedRef.current) {
      setAvailableUpdate(update);
    }
  }, []);

  useEffect(() => {
    if (dbReady && isOnboarded === true && !isLocked) {
      runUpdateCheck();
    }
  }, [dbReady, isOnboarded, isLocked, runUpdateCheck]);

  // Lock app when it has been in background/inactive for 30+ seconds (wall-clock based,
  // because JS timers are suspended while the OS sleeps the app).
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextState) => {
      if (
        appState.current === "active" &&
        (nextState === "background" || nextState === "inactive")
      ) {
        if (backgroundedAt.current === null) {
          backgroundedAt.current = Date.now();
        }
      }
      if (nextState === "active") {
        let shouldLock = false;
        if (backgroundedAt.current !== null) {
          const elapsed = Date.now() - backgroundedAt.current;
          backgroundedAt.current = null;
          const state = useAppStore.getState();
          if (elapsed >= 30_000 && state.isOnboarded && !state.isLocked) {
            shouldLock = true;
            lock();
          }
        }
        // Only query notifications DB once migrations are confirmed complete
        if (useNotificationsStore.getState().migrationsReady) {
          checkAndCreateDueNotifications()
            .then(() => refreshUnreadCount())
            .catch(console.error);

          const state = useAppStore.getState();
          if (!shouldLock && state.isOnboarded && !state.isLocked) {
            runUpdateCheck();
          }
        }
      }
      appState.current = nextState;
    });

    return () => {
      subscription.remove();
    };
  }, [lock, refreshUnreadCount, runUpdateCheck]);

  // Step 1: wait for nav context to exist, then set navReady on next render
  useEffect(() => {
    if (navState?.key) setNavReady(true);
  }, [navState?.key]);

  // Step 2: navigate only after navReady and dbReady — ensures Expo Router and DB are ready
  useEffect(() => {
    if (!navReady || !dbReady || isOnboarded === null) return;

    if (!isOnboarded) {
      router.replace("/(onboarding)");
      return;
    }

    if (isLocked) {
      router.replace("/(auth)/lock");
    } else {
      router.replace("/(tabs)");
    }
  }, [navReady, dbReady, isOnboarded, isLocked]);

  if (error) {
    console.error("DB migration error:", error);
  }

  if (error || dbError) {
    return (
      <GestureHandlerRootView style={{ flex: 1 }} className={isDark ? "dark" : ""}>
        <View className="flex-1 items-center justify-center bg-gray-50 dark:bg-gray-950 px-8 gap-3">
          <Text className="text-red-600 dark:text-red-400 text-xl font-bold text-center">
            Database Error
          </Text>
          <Text className="text-gray-600 dark:text-gray-300 text-sm text-center">
            Could not initialize your local database. Please restart the app or reinstall after backing up your data.
          </Text>
          <Text className="text-gray-400 dark:text-gray-500 text-xs text-center">
            {error?.message ?? dbError}
          </Text>
        </View>
        <StatusBar style={isDark ? "light" : "dark"} backgroundColor="#15803d" />
      </GestureHandlerRootView>
    );
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }} className={isDark ? "dark" : ""}>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(onboarding)" />
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen
          name="(settings)/categories"
          options={{
            headerShown: true,
            title: "Categories",
            headerStyle: { backgroundColor: headerBg },
            headerTintColor: headerTint,
            headerTitleStyle: { fontWeight: "700", color: headerTitle },
            headerShadowVisible: false,
          }}
        />
        <Stack.Screen
          name="(settings)/tags"
          options={{
            headerShown: true,
            title: "Tags",
            headerStyle: { backgroundColor: headerBg },
            headerTintColor: headerTint,
            headerTitleStyle: { fontWeight: "700", color: headerTitle },
            headerShadowVisible: false,
          }}
        />
        <Stack.Screen
          name="(settings)/recurring"
          options={{
            headerShown: true,
            title: "Recurring",
            headerStyle: { backgroundColor: headerBg },
            headerTintColor: headerTint,
            headerTitleStyle: { fontWeight: "700", color: headerTitle },
            headerShadowVisible: false,
          }}
        />
        <Stack.Screen
          name="edit-transaction"
          options={{
            headerShown: true,
            title: "Edit Transaction",
            headerStyle: { backgroundColor: headerBg },
            headerTintColor: headerTint,
            headerTitleStyle: { fontWeight: "700", color: headerTitle },
            headerShadowVisible: false,
          }}
        />
      </Stack>
      {(!navReady || !dbReady || isOnboarded === null) && (
        <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "#15803d" }} />
      )}
      <UpdateModal
        update={availableUpdate}
        onDismiss={() => {
          updateDismissedRef.current = true;
          setAvailableUpdate(null);
        }}
      />
      <StatusBar style={isDark ? "light" : "dark"} backgroundColor="#15803d" />
    </GestureHandlerRootView>
  );
}
