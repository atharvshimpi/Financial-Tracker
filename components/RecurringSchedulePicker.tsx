import { useState } from "react";
import { View, Text, TouchableOpacity, Modal, TouchableWithoutFeedback } from "react-native";
import { useColorScheme } from "nativewind";

export type RecurringFrequency = "daily" | "weekly" | "monthly" | "yearly";

const FREQUENCIES: { key: RecurringFrequency; label: string }[] = [
  { key: "daily",   label: "Daily"   },
  { key: "weekly",  label: "Weekly"  },
  { key: "monthly", label: "Monthly" },
  { key: "yearly",  label: "Yearly"  },
];

const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const DAY_LABELS = ["Su","Mo","Tu","We","Th","Fr","Sa"];

function buildGrid(year: number, month: number): (Date | null)[][] {
  const first = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: (Date | null)[] = Array(first).fill(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(year, month, d));
  while (cells.length % 7 !== 0) cells.push(null);
  const rows: (Date | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));
  return rows;
}

function sameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

export function strToDate(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function dateToStr(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function formatDisplay(d: Date): string {
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

type Props = {
  frequency: RecurringFrequency | undefined;
  nextDue: string | undefined;
  onFrequencyChange: (f: RecurringFrequency) => void;
  onNextDueChange: (d: string) => void;
};

export function RecurringSchedulePicker({ frequency, nextDue, onFrequencyChange, onNextDueChange }: Props) {
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const nextDueDate = nextDue ? strToDate(nextDue) : tomorrow;

  const [open, setOpen] = useState(false);
  const [view, setView] = useState({ year: nextDueDate.getFullYear(), month: nextDueDate.getMonth() });

  function shiftMonth(delta: number) {
    setView((v) => {
      let m = v.month + delta;
      let y = v.year;
      if (m < 0)  { m = 11; y--; }
      if (m > 11) { m = 0;  y++; }
      return { year: y, month: m };
    });
  }

  function select(date: Date) {
    onNextDueChange(dateToStr(date));
    setOpen(false);
  }

  const grid = buildGrid(view.year, view.month);

  return (
    <View className="bg-white dark:bg-gray-900 border-2 border-gray-200 dark:border-gray-700 rounded-2xl px-4 py-3 gap-4">
      {/* Frequency pills */}
      <View className="gap-2">
        <Text className="text-gray-600 dark:text-gray-400 text-sm font-medium">Frequency</Text>
        <View className="flex-row gap-2">
          {FREQUENCIES.map((f) => (
            <TouchableOpacity
              key={f.key}
              onPress={() => onFrequencyChange(f.key)}
              className={`px-3 py-1.5 rounded-full ${
                frequency === f.key ? "bg-brand-600" : "bg-gray-100 dark:bg-gray-800"
              }`}
              activeOpacity={0.7}
            >
              <Text className={`text-sm font-medium ${
                frequency === f.key ? "text-white" : "text-gray-600 dark:text-gray-300"
              }`}>
                {f.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {/* Next due date button */}
      <View className="gap-2">
        <Text className="text-gray-600 dark:text-gray-400 text-sm font-medium">Next Due Date</Text>
        <TouchableOpacity
          onPress={() => {
            setView({ year: nextDueDate.getFullYear(), month: nextDueDate.getMonth() });
            setOpen(true);
          }}
          className="bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl px-4 h-11 flex-row items-center justify-between"
          activeOpacity={0.8}
        >
          <Text className="text-gray-800 dark:text-gray-200 font-medium">
            📅  {nextDue ? formatDisplay(nextDueDate) : "Select date"}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Calendar modal */}
      <Modal visible={open} transparent animationType="fade">
        <TouchableWithoutFeedback onPress={() => setOpen(false)}>
          <View className="flex-1 bg-black/50 items-center justify-center px-4">
            <TouchableWithoutFeedback>
              <View
                className="rounded-3xl p-4 w-full max-w-sm"
                style={{ backgroundColor: isDark ? "#111827" : "#ffffff" }}
              >
                {/* Month nav */}
                <View className="flex-row items-center justify-between mb-3">
                  <TouchableOpacity onPress={() => shiftMonth(-1)} className="w-9 h-9 items-center justify-center">
                    <Text className="text-gray-600 dark:text-gray-300 text-lg">‹</Text>
                  </TouchableOpacity>
                  <Text className="text-gray-900 dark:text-gray-100 font-bold text-base">
                    {MONTHS[view.month]} {view.year}
                  </Text>
                  <TouchableOpacity onPress={() => shiftMonth(1)} className="w-9 h-9 items-center justify-center">
                    <Text className="text-gray-600 dark:text-gray-300 text-lg">›</Text>
                  </TouchableOpacity>
                </View>

                {/* Day headers */}
                <View className="flex-row mb-1">
                  {DAY_LABELS.map((d) => (
                    <Text key={d} className="flex-1 text-center text-gray-400 dark:text-gray-500 text-xs font-semibold">{d}</Text>
                  ))}
                </View>

                {/* Calendar grid */}
                {grid.map((row, ri) => (
                  <View key={ri} className="flex-row">
                    {row.map((date, ci) => {
                      if (!date) return <View key={ci} className="flex-1 h-9" />;
                      const isSelected = sameDay(date, nextDueDate);
                      const isPast = date <= today;
                      const isToday = sameDay(date, today);
                      return (
                        <TouchableOpacity
                          key={ci}
                          className={`flex-1 h-9 items-center justify-center rounded-full mx-0.5 my-0.5 ${
                            isSelected ? "bg-brand-600" : ""
                          }`}
                          onPress={() => !isPast && select(date)}
                          activeOpacity={isPast ? 1 : 0.7}
                        >
                          <Text className={
                            isPast     ? "text-gray-300 dark:text-gray-700 text-sm" :
                            isSelected ? "text-white font-bold text-sm" :
                            isToday    ? "text-brand-600 font-bold text-sm" :
                                         "text-gray-800 dark:text-gray-200 text-sm"
                          }>
                            {date.getDate()}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                ))}

                {/* Tomorrow shortcut */}
                <TouchableOpacity
                  onPress={() => select(tomorrow)}
                  className="mt-3 py-2 items-center border border-brand-200 dark:border-brand-700 rounded-xl"
                >
                  <Text className="text-brand-600 dark:text-brand-400 font-semibold text-sm" style={{ lineHeight: 20 }}>Tomorrow</Text>
                </TouchableOpacity>
              </View>
            </TouchableWithoutFeedback>
          </View>
        </TouchableWithoutFeedback>
      </Modal>
    </View>
  );
}
