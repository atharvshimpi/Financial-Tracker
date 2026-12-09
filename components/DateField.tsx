import { useState } from "react";
import { View, Text, TouchableOpacity, Modal, TouchableWithoutFeedback } from "react-native";
import { useColorScheme } from "nativewind";

// ─── Helpers ─────────────────────────────────────────────────────────────────

const MONTHS = [
  "January","February","March","April","May","June",
  "July","August","September","October","November","December",
];
const DAYS = ["Su","Mo","Tu","We","Th","Fr","Sa"];

function sameDay(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function formatDisplay(date: Date): string {
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  if (sameDay(date, today)) return "Today";
  if (sameDay(date, yesterday)) return "Yesterday";
  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: date.getFullYear() !== today.getFullYear() ? "numeric" : undefined,
  });
}

/** Build the 6-row grid for a given month view */
function buildGrid(year: number, month: number): (Date | null)[][] {
  const first = new Date(year, month, 1).getDay(); // 0=Sun
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: (Date | null)[] = Array(first).fill(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(year, month, d));
  while (cells.length % 7 !== 0) cells.push(null);
  const rows: (Date | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));
  return rows;
}

// ─── Component ───────────────────────────────────────────────────────────────

type Props = {
  value: Date;
  onChange: (date: Date) => void;
};

export function DateField({ value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const today = new Date();
  const [view, setView] = useState({ year: value.getFullYear(), month: value.getMonth() });
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";

  function shiftMonth(delta: number) {
    setView((v) => {
      let m = v.month + delta;
      let y = v.year;
      if (m < 0) { m = 11; y--; }
      if (m > 11) { m = 0; y++; }
      return { year: y, month: m };
    });
  }

  function select(date: Date) {
    const now = new Date();
    const resolved = sameDay(date, now)
      ? now
      : new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12, 0, 0);
    onChange(resolved);
    setOpen(false);
  }

  const grid = buildGrid(view.year, view.month);

  return (
    <View className="gap-1">
      <Text className="text-gray-600 dark:text-gray-400 text-sm font-medium">Date *</Text>

      <TouchableOpacity
        className="bg-white dark:bg-gray-900 border-2 border-gray-200 dark:border-gray-700 rounded-2xl px-4 h-14 flex-row items-center justify-between"
        onPress={() => {
          setView({ year: value.getFullYear(), month: value.getMonth() });
          setOpen(true);
        }}
        activeOpacity={0.8}
      >
        <Text className="flex-1 text-gray-900 dark:text-gray-100 text-base font-medium" numberOfLines={1}>
          📅  {formatDisplay(value)}
        </Text>
        <Text className="text-gray-400 dark:text-gray-500 text-xs" style={{ flexShrink: 0 }}>
          {value.toLocaleDateString("en-IN", { weekday: "short" })}
        </Text>
      </TouchableOpacity>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <TouchableWithoutFeedback onPress={() => setOpen(false)}>
          <View className="flex-1 bg-black/50 items-center justify-center px-4">
            <TouchableWithoutFeedback>
              <View
                className="rounded-3xl p-4 w-full max-w-sm"
                style={{ backgroundColor: isDark ? "#111827" : "#ffffff" }}
              >

                {/* Month / year nav */}
                <View className="flex-row items-center justify-between mb-3">
                  <TouchableOpacity
                    onPress={() => shiftMonth(-1)}
                    className="w-9 h-9 items-center justify-center"
                  >
                    <Text className="text-gray-600 dark:text-gray-300 text-lg" style={{ lineHeight: 24 }}>‹</Text>
                  </TouchableOpacity>

                  <Text className="text-gray-900 dark:text-gray-100 font-bold text-base">
                    {MONTHS[view.month]} {view.year}
                  </Text>

                  <TouchableOpacity
                    onPress={() => shiftMonth(1)}
                    className="w-9 h-9 items-center justify-center"
                  >
                    <Text className="text-gray-600 dark:text-gray-300 text-lg" style={{ lineHeight: 24 }}>›</Text>
                  </TouchableOpacity>
                </View>

                {/* Day headers */}
                <View className="flex-row mb-1">
                  {DAYS.map((d) => (
                    <Text key={d} className="flex-1 text-center text-gray-400 dark:text-gray-500 text-xs font-semibold">
                      {d}
                    </Text>
                  ))}
                </View>

                {/* Calendar grid */}
                {grid.map((row, ri) => (
                  <View key={ri} className="flex-row">
                    {row.map((date, ci) => {
                      if (!date) {
                        return <View key={ci} className="flex-1 h-9" />;
                      }
                      const isSelected = sameDay(date, value);
                      const isToday = sameDay(date, today);
                      return (
                        <TouchableOpacity
                          key={ci}
                          className={`flex-1 h-9 items-center justify-center rounded-full mx-0.5 my-0.5 ${
                            isSelected ? "bg-brand-600" : ""
                          }`}
                          onPress={() => select(date)}
                          activeOpacity={0.7}
                        >
                          <Text className={
                            isSelected
                              ? "text-white font-bold text-sm"
                              : isToday
                              ? "text-brand-600 font-bold text-sm"
                              : "text-gray-800 dark:text-gray-200 text-sm"
                          }>
                            {date.getDate()}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                ))}

                {/* Today shortcut */}
                <TouchableOpacity
                  onPress={() => select(today)}
                  className="mt-3 py-2 items-center border border-brand-200 dark:border-brand-700 rounded-xl"
                >
                  <Text className="text-brand-600 dark:text-brand-400 font-semibold text-sm" style={{ lineHeight: 20 }}>Today</Text>
                </TouchableOpacity>

              </View>
            </TouchableWithoutFeedback>
          </View>
        </TouchableWithoutFeedback>
      </Modal>
    </View>
  );
}
