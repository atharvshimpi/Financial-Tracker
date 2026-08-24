import * as SecureStore from "expo-secure-store";

export type AppColorScheme = "light" | "dark" | "system";

const KEY = "app_color_scheme";

export async function loadSavedColorScheme(): Promise<AppColorScheme> {
  const v = await SecureStore.getItemAsync(KEY);
  if (v === "light" || v === "dark" || v === "system") return v;
  return "system";
}

export async function saveColorScheme(scheme: AppColorScheme) {
  await SecureStore.setItemAsync(KEY, scheme);
}
