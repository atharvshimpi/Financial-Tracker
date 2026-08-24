# Financial Tracker

A private, on-device personal finance tracker built with Expo / React Native. Log income and expenses, visualize spending trends, track recurring bills, and keep it all local — no account, no server, no data leaving your phone.

<p align="center">
  <img src="./screenshot.png" width="45%" alt="Dashboard screenshot" />
  <img src="./screenshot1.png" width="45%" alt="Transactions screenshot" />
</p>

## Features

- **Dashboard** — income/expense summary cards and bar, line, and pie charts, filterable by Today / Week / Month / Year / All Time, or a custom **pay cycle** (e.g. salary-day to salary-day) that you define.
- **Transactions** — add, edit, search, and filter transactions by category, tag, payment method, or date range.
- **Voice entry** — speak a transaction ("Spent 250 on lunch") and have the name, amount, and category parsed automatically.
- **Recurring transactions** — schedule daily/weekly/monthly/yearly bills; the app tracks the next due date and reminds you when one is due, both as an in-app notification and an OS push notification.
- **Categories & tags** — fully customizable categories (with color and icon) and tags for organizing transactions, seeded with a sensible set of defaults.
- **CSV import** — bring in existing transaction history in bulk.
- **PDF reports** — generate and share a spending report.
- **App lock** — biometric/PIN lock on launch and after 30 seconds in the background, plus a "hide from recent apps" flag so the screen isn't visible in the OS app switcher.
- **Light/dark theme**, with your preference remembered across launches.

## Tech stack

- [Expo](https://expo.dev) + [Expo Router](https://docs.expo.dev/router/introduction/) (file-based routing) on React Native
- [Drizzle ORM](https://orm.drizzle.team/) over [expo-sqlite](https://docs.expo.dev/versions/latest/sdk/sqlite/) — local, offline-first storage
- [Zustand](https://github.com/pmndrs/zustand) for state, with `expo-secure-store` for anything that needs to persist
- [NativeWind](https://www.nativewind.dev/) (Tailwind CSS for React Native) for styling
- [React Hook Form](https://react-hook-form.com/) + [Zod](https://zod.dev/) for form handling and validation
- [react-native-gifted-charts](https://github.com/Abhinandan-Kushwaha/react-native-gifted-charts) for dashboard charts
- `expo-local-authentication`, `expo-notifications`, `expo-speech-recognition`, `expo-print`/`expo-sharing` for biometrics, notifications, voice input, and PDF export respectively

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
lib/            CSV import, PDF report generation, notifications, voice parsing, theming
stores/         Zustand stores (lock state, pay-cycle settings, notifications, etc.)
hooks/          Shared hooks (biometric lock, voice input, color scheme)
plugins/        Custom Expo config plugins (ABI filtering, FLAG_SECURE)
```

See `CLAUDE.md` for a deeper architectural walkthrough (recurring-transaction logic, migration strategy, state management conventions, etc.).

## Database

Schema changes go in `db/schema.ts`, then generate a migration:

```bash
npx drizzle-kit generate
```

Migrations run automatically on app startup — there's no separate migrate command to invoke.

## License

Private project — no license specified.
