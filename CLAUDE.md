# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Financial Tracker — an Expo/React Native (Expo Router) personal finance app with a local SQLite database (via Drizzle ORM). No backend; all data lives on-device.

## Commands

```bash
npm install            # install dependencies
npm start              # expo start — dev server (scan QR / press a/i/w)
npm run android        # expo run:android — build & launch on Android
npm run ios            # expo run:ios — build & launch on iOS
npm run web            # expo start --web
npm run lint           # expo lint (ESLint, flat config in eslint.config.js)
```

There is no test suite/framework configured in this repo (no jest/vitest, no `test` script).

### Database (Drizzle + expo-sqlite)

- Schema lives in `db/schema.ts`. After changing it, generate a migration:
  ```bash
  npx drizzle-kit generate
  ```
  This writes SQL into `drizzle/` and updates `drizzle/migrations.js` (the bundled migration list imported by the app). Migrations run automatically on app startup via `useMigrations` in `app/_layout.tsx` — there is no separate "migrate" command to run manually.
- `drizzle.config.ts` uses `dialect: "sqlite"`, `driver: "expo"`.
- `db/index.ts` enables `PRAGMA foreign_keys = ON` on the shared SQLite handle so `ON DELETE CASCADE` and FK constraints are enforced.
- Beyond the generated migrations, `db/seed.ts#runDatabaseBootstrap()` runs incremental one-time setup gated by `PRAGMA user_version` (`CURRENT_BOOTSTRAP_VERSION = 3`: v1 seeds default categories, migrates legacy emoji icons without overwriting user icons, patches `recurring_*` columns and `app_notifications`, and cleans orphan rows; v2 deduplicates notifications and creates SQLite indexes; v3 adds `app_notifications.is_dismissed` so cleared reminders stay dismissed). Do **not** bump `0001`'s `when` timestamp in `drizzle/meta/_journal.json` (it predates `0000`, and bumping it would crash existing devices with duplicate column errors); add future incremental schema/index fixups by bumping `CURRENT_BOOTSTRAP_VERSION` in `db/seed.ts`.

## Architecture

**Routing**: `app/` uses Expo Router file-based routing with route groups:
- `(onboarding)` — first-run flow, shown when `ft_onboarded` isn't set in SecureStore.
- `(auth)/lock.tsx` — biometric/PIN lock screen, shown when the store's `isLocked` is true.
- `(tabs)` — main app (dashboard `index`, `transactions`, `add`, `settings`).
- `(settings)/categories|tags|recurring` and top-level `edit-transaction.tsx` are pushed as headered stack screens (registered explicitly in `app/_layout.tsx` with shared header styling).

`app/_layout.tsx` is the composition root: it runs DB migrations, seeds/patches the DB, restores the saved color scheme, loads pay-cycle settings, wires up notification permissions/channels, and owns the app-lock-on-background timer (30s) before deciding which route group to redirect into. Routing decisions there depend on navigation being ready (`useRootNavigationState`) — don't call `router.replace` before that gate.

**Data layer**: `db/schema.ts` defines five tables — `categories`, `tags`, `transactions`, `transactionTags` (join table), `appNotifications` (in-app reminders for recurring transactions, distinct from OS push notifications). All query/mutation logic is centralized in `db/queries.ts` (no ORM calls scattered through components) — grep there first before adding a new query. Money amounts are stored as `real`; dates as unix-epoch timestamps except the recurring-schedule fields (`recurringNextDue`, notification `dueDate`) which are plain `"YYYY-MM-DD"` strings for simple lexical comparison.

**Recurring transactions**: a transaction with `isRecurring=true` carries `recurringFrequency` (`daily|weekly|monthly|yearly`) and `recurringNextDue`. `db/queries.ts#advanceRecurringNextDue` computes the next due date with month/year-end clamping (e.g. Jan 31 + 1 month → Feb 28/29, not overflow into March). `checkAndCreateDueNotifications` (run on startup and on foreground-resume in `app/_layout.tsx`) finds due transactions and inserts an `appNotifications` row if one doesn't already exist for that due date — this is what drives the in-app notification badge/list, separate from `lib/notifications.ts`'s OS-level scheduled push notifications (`expo-notifications`).

**State management**: Zustand stores in `stores/`, each scoped to one concern and persisting to `expo-secure-store` where state must survive restarts (`lock-store` — onboarding/lock state, `settings-store` — pay-cycle start/end dates, notification reminder prefs live in `lib/notifications.ts`'s own SecureStore keys rather than a store). `stores/edit-store.ts` and `stores/pending-filter.ts` are transient (in-memory only) — used to pass data between screens (e.g. into `edit-transaction.tsx` or a filter sheet) without route params.

**Validation**: `lib/validations.ts` holds Zod schemas used with `react-hook-form` (`@hookform/resolvers`). Note `TransactionFormValues` is a hand-written type distinct from the Zod-inferred type, because `categoryId` needs to be `undefined` before the user picks a category while the schema requires a `number`.

**Styling**: NativeWind (Tailwind for React Native) — `global.css` + `tailwind.config.js`, classes applied via `className` on RN components. Dark mode is driven by `useColorScheme` from `nativewind`, toggled/persisted through `lib/theme.ts`.

**Native config plugins**: `plugins/withAbiFilters.js` restricts Android ABIs to `arm64-v8a`/`armeabi-v7a`; `plugins/withFlagSecure.js` sets `FLAG_SECURE` (blocks screenshots/recents-preview) since this is a finance app; `plugins/withGradleJvmArgs.js` raises Gradle heap/Metaspace in `android/gradle.properties` to prevent CI `OutOfMemoryError: Metaspace`. All three are registered in `app.json`'s `expo.plugins`.

**Other libs** (`lib/`): `dates.ts` (shared local date/period helpers), `appUpdater.ts` (combined GitHub Releases + EAS OTA update checker), `csvImport.ts` (atomic bulk transaction import supporting 9- and 11-column CSVs), `reportGenerator.ts` (PDF export via `expo-print`/`expo-sharing`), `voiceParser.ts` + `hooks/use-voice-input.ts` (parses spoken input into a transaction via `expo-speech-recognition`).

**Path alias**: `@/*` maps to the repo root (see `tsconfig.json`), e.g. `import { db } from "@/db"`.

## Releases & CI/CD

- **Target platform**: Android-only for now; `EXPO_TOKEN` is configured in GitHub Actions repository secrets.
- **OTA updates (`.github/workflows/ota-update.yml`)**: Runs `tsc --noEmit` + `eslint .` and publishes JS/TS updates to the `production` branch via `eas update` on push to `main` (and `workflow_dispatch`). Works even while the repo is private. Uses `runtimeVersion: { policy: "appVersion" }` in `app.json`.
- **Native APK releases (`.github/workflows/android-release.yml`)**: Triggered by `v*` tags (or manual `workflow_dispatch`); builds `financial-tracker.apk` on `ubuntu-latest` via `eas build --platform android --profile production --local` (using Expo's managed signing keystore), uploads a 14-day workflow artifact, and creates a GitHub Release when triggered by a `v*` tag.
- **Important version-bump rule for `android-release.yml`**: `eas.json` sets `"appVersionSource": "local"` (so `eas build --local` reads versions directly from `app.json` rather than auto-incrementing remotely). Before tagging a new native release (`vX.Y.Z`), always bump both `expo.version` and `expo.android.versionCode` in `app.json`.
- **Private repo & native APK popup (`lib/appUpdater.ts`)**: Unauthenticated GitHub Releases API checks return `404` while the repo is private (silently ignored, falling through to EAS OTA). Either making the repo public or setting `expo.extra.releaseRepo` in `app.json` to a public releases-only repo enables automatic native APK update popups.
