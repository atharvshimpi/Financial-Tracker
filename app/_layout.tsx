import "../global.css";

import { useEffect, useRef, useState } from "react";
import { AppState, View, type AppStateStatus } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { Stack, router, useRootNavigationState } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useMigrations } from "drizzle-orm/expo-sqlite/migrator";
import { useColorScheme } from "nativewind";
import { db } from "@/db";
import migrations from "@/drizzle/migrations";
import { seedDefaultCategories, migrateDefaultCategoryIcons, migrateCategories_v2, ensureRecurringSchema } from "@/db/seed";
import { useAppStore } from "@/stores/lock-store";
import { useCycleStore } from "@/stores/settings-store";
import { useNotificationsStore } from "@/stores/notifications-store";
import { loadSavedColorScheme } from "@/lib/theme";
import { setupNotificationChannel, setupNotificationHandler } from "@/lib/notifications";
import { checkAndCreateDueNotifications } from "@/db/queries";

export const unstable_settings = {
  anchor: "(tabs)",
};

export default function RootLayout() {
  const { success: migrationsRan, error } = useMigrations(db, migrations);
  const { isOnboarded, isLocked, lock, checkOnboardingStatus } = useAppStore();
  const { loadCycleSettings } = useCycleStore();
  const { refreshUnreadCount, setMigrationsReady } = useNotificationsStore();
  const navState = useRootNavigationState();
  const [navReady, setNavReady] = useState(false);
  const appState = useRef<AppStateStatus>(AppState.currentState);
  const { colorScheme, setColorScheme } = useColorScheme();

  const isDark = colorScheme === "dark";
  const headerBg    = isDark ? "#111827" : "#ffffff";
  const headerTitle = isDark ? "#f9fafb" : "#111827";
  const headerTint  = isDark ? "#4ade80" : "#15803d";

  // Restore saved color scheme preference on mount
  useEffect(() => {
    loadSavedColorScheme().then(setColorScheme);
  }, []);

  // Check if user has gone through onboarding before
  useEffect(() => {
    checkOnboardingStatus();
  }, []);

  // Load persisted pay cycle settings
  useEffect(() => { loadCycleSettings(); }, []);

  // Seed default categories once migrations complete, then enable notifications
  useEffect(() => {
    if (migrationsRan) {
      seedDefaultCategories()
        .then(() => migrateDefaultCategoryIcons())
        .then(() => migrateCategories_v2())
        .then(() => ensureRecurringSchema())   // idempotent: adds columns/table if missing
        .then(() => setMigrationsReady())      // unlock notification queries
        .then(() => checkAndCreateDueNotifications())
        .then(() => refreshUnreadCount())
        .catch(console.error);
    }
  }, [migrationsRan]);

  // Set up Android notification channel and foreground handler once on startup
  useEffect(() => { setupNotificationHandler(); setupNotificationChannel(); }, []);

  // Lock app when it goes to background for more than 30 seconds
  useEffect(() => {
    let backgroundTimer: ReturnType<typeof setTimeout> | null = null;

    const subscription = AppState.addEventListener("change", (nextState) => {
      if (
        appState.current === "active" &&
        (nextState === "background" || nextState === "inactive")
      ) {
        backgroundTimer = setTimeout(lock, 30_000);
      }
      if (nextState === "active") {
        if (backgroundTimer) {
          clearTimeout(backgroundTimer);
          backgroundTimer = null;
        }
        // Only query notifications DB once migrations are confirmed complete
        if (useNotificationsStore.getState().migrationsReady) {
          checkAndCreateDueNotifications()
            .then(() => refreshUnreadCount())
            .catch(console.error);
        }
      }
      appState.current = nextState;
    });

    return () => {
      subscription.remove();
      if (backgroundTimer) clearTimeout(backgroundTimer);
    };
  }, [lock]);

  // Step 1: wait for nav context to exist, then set navReady on next render
  useEffect(() => {
    if (navState?.key) setNavReady(true);
  }, [navState?.key]);

  // Step 2: navigate only after navReady — ensures Expo Router's assertIsReady passes
  useEffect(() => {
    if (!navReady || isOnboarded === null) return;

    if (!isOnboarded) {
      router.replace("/(onboarding)");
      return;
    }

    if (isLocked) {
      router.replace("/(auth)/lock");
    } else {
      router.replace("/(tabs)");
    }
  }, [navReady, isOnboarded, isLocked]);

  if (error) {
    console.error("DB migration error:", error);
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
      {(!navReady || isOnboarded === null) && (
        <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "#15803d" }} />
      )}
      <StatusBar style={isDark ? "light" : "dark"} backgroundColor="#15803d" />
    </GestureHandlerRootView>
  );
}
