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
- Beyond the generated migrations, `db/seed.ts` performs idempotent startup fixups that run every launch (seeding default categories, icon migrations, schema patches for `recurring_*` columns and the `app_notifications` table via `ALTER TABLE`/`CREATE TABLE IF NOT EXISTS`). When adding a column outside of a fresh migration, follow this pattern (try/catch `ALTER TABLE`, ignore "already exists") rather than assuming a clean migration history on installed devices.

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

**Native config plugins**: `plugins/withAbiFilters.js` restricts Android ABIs to `arm64-v8a`/`armeabi-v7a`; `plugins/withFlagSecure.js` sets `FLAG_SECURE` (blocks screenshots/recents-preview) since this is a finance app. Both are registered in `app.json`'s `expo.plugins`.

**Other libs** (`lib/`): `csvImport.ts` (bulk transaction import), `reportGenerator.ts` (PDF export via `expo-print`/`expo-sharing`), `voiceParser.ts` + `hooks/use-voice-input.ts` (parses spoken input into a transaction via `expo-speech-recognition`).

**Path alias**: `@/*` maps to the repo root (see `tsconfig.json`), e.g. `import { db } from "@/db"`.
