# Financial Tracker

A privacy-first, offline personal finance tracker for Android built with Expo and React Native. Log income and expenses, visualize spending trends, track recurring bills, and keep all data local on your device — no account, no backend, no cloud sync.

## Features

- **Dashboard** — income/expense summary cards and bar, line, and pie charts, filterable by Today / Week / Month / Year / All Time, or a custom **pay cycle** (e.g. salary-day to salary-day) that you define.
- **Transactions** — add, edit, search, and filter transactions by category, tag, payment method, or date range.
- **Voice entry** — speak a transaction ("Spent 250 on lunch") and have the name, amount, and category parsed automatically.
- **Recurring transactions** — schedule daily/weekly/monthly/yearly bills; the app tracks the next due date and reminds you when one is due, both as an in-app notification and an OS push notification.
- **Categories & tags** — fully customizable categories (with color and icon) and tags for organizing transactions, seeded with a sensible set of defaults.
- **CSV backup & import** — export all transactions to phone storage or restore from a CSV backup.
- **PDF reports** — generate and share a spending report.
- **App lock** — biometric/PIN lock on launch and after 30 seconds in the background, plus a "hide from recent apps" flag so the screen isn't visible in the OS app switcher.
- **Light/dark theme**, with your preference remembered across launches.
- **In-app updates** — automatic EAS OTA updates for JS/UI improvements and GitHub Releases alerts for new Android APKs.

## Tech stack

- [Expo](https://expo.dev) + [Expo Router](https://docs.expo.dev/router/introduction/) (file-based routing) on React Native
- [Drizzle ORM](https://orm.drizzle.team/) over [expo-sqlite](https://docs.expo.dev/versions/latest/sdk/sqlite/) — local, offline-first storage
- [Zustand](https://github.com/pmndrs/zustand) for state, with `expo-secure-store` for anything that needs to persist
- [NativeWind](https://www.nativewind.dev/) (Tailwind CSS for React Native) for styling
- [React Hook Form](https://react-hook-form.com/) + [Zod](https://zod.dev/) for form handling and validation
- [react-native-gifted-charts](https://github.com/Abhinandan-Kushwaha/react-native-gifted-charts) for dashboard charts
- `expo-local-authentication`, `expo-notifications`, `expo-speech-recognition`, `expo-print`/`expo-sharing`, and `expo-updates` for biometrics, notifications, voice input, PDF export, and OTA updates respectively

## Getting started

```bash
npm install
npm start
```

This opens the Expo dev tools, where you can launch the app in:

- a [development build](https://docs.expo.dev/develop/development-builds/introduction/) on a physical device or emulator
- an [Android emulator](https://docs.expo.dev/workflow/android-studio-emulator/) or [iOS simulator](https://docs.expo.dev/workflow/ios-simulator/)
- the web (`npm run web`)

Because this app relies on native modules (SQLite, biometrics, notifications, speech recognition) that aren't available in Expo Go, use a development build for full functionality:

```bash
npm run android   # or
npm run ios
```

### Other scripts

```bash
npm run lint             # ESLint (eslint-config-expo)
npm run generate-icons   # regenerate adaptive icon assets
```

## Project structure

```
app/            Expo Router screens (file-based routing)
  (onboarding)/   first-run flow
  (auth)/         biometric/PIN lock screen
  (tabs)/         dashboard, transactions, add, settings
  (settings)/     categories, tags, recurring management
components/     Reusable UI (forms, pickers, cards, charts helpers)
db/             Drizzle schema, queries, and startup seed/migration logic
drizzle/        Generated SQL migrations
lib/            CSV import, PDF report generation, notifications, voice parsing, theming, app updates
stores/         Zustand stores (lock state, pay-cycle settings, notifications, etc.)
hooks/          Shared hooks (biometric lock, voice input, color scheme)
plugins/        Custom Expo config plugins (ABI filtering, FLAG_SECURE, Gradle JVM args)
```

See `CLAUDE.md` for a deeper architectural walkthrough (recurring-transaction logic, migration strategy, state management conventions, etc.).

## Database

Schema changes go in `db/schema.ts`, then generate a migration:

```bash
npx drizzle-kit generate
```

Migrations run automatically on app startup — there's no separate migrate command to invoke.

## License

No license specified — all rights reserved.
