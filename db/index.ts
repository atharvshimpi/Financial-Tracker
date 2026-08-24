import { drizzle } from "drizzle-orm/expo-sqlite";
import { openDatabaseSync } from "expo-sqlite";
import * as schema from "./schema";

// Open a single shared database connection for the whole app lifetime.
// WAL mode is enabled by default in expo-sqlite v14+ for better performance.
const sqlite = openDatabaseSync("financial-tracker.db", {
  enableChangeListener: true,
});

export const db = drizzle(sqlite, { schema });
