import { useState, useEffect } from "react";
import {
  View, Text, TouchableOpacity, Modal,
  FlatList, TouchableWithoutFeedback, useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useColorScheme } from "nativewind";
import { getCategories } from "@/db/queries";
import { CategoryIcon } from "@/components/CategoryIcon";
import type { Category } from "@/db/schema";

type Props = {
  value: number | undefined;
  type: "income" | "expense";
  onChange: (id: number, name: string) => void;
  error?: string;
};

export function CategoryPicker({ value, type, onChange, error }: Props) {
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<Category[]>([]);
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  useEffect(() => {
    getCategories(type).then(setList);
  }, [type]);

  useEffect(() => {
    if (open) {
      getCategories(type).then(setList);
    }
  }, [open, type]);

  const selected = list.find((c) => c.id === value) ?? null;

  function handleSelect(cat: Category) {
    onChange(cat.id, cat.name);
    setOpen(false);
  }

  return (
    <View className="gap-1">
      <Text className="text-gray-600 dark:text-gray-400 text-sm font-medium">Category *</Text>

      <TouchableOpacity
        className={`bg-white dark:bg-gray-900 border-2 rounded-2xl px-4 h-14 flex-row items-center justify-between ${
          error ? "border-red-400" : "border-gray-200 dark:border-gray-700"
        }`}
        onPress={() => setOpen(true)}
        activeOpacity={0.8}
      >
        {selected ? (
          <View className="flex-row items-center gap-2 flex-1">
            <View
              className="w-7 h-7 rounded-full items-center justify-center"
              style={{ backgroundColor: selected.color + "22", flexShrink: 0 }}
            >
              <CategoryIcon icon={selected.icon} color={selected.color} size={15} />
            </View>
            <Text className="flex-1 text-gray-900 dark:text-gray-100 font-medium" numberOfLines={1}>{selected.name}</Text>
          </View>
        ) : (
          <Text className="flex-1 text-gray-400 dark:text-gray-500" numberOfLines={1}>Select a category</Text>
        )}
        <Ionicons name="chevron-forward" size={16} color="#9ca3af" style={{ flexShrink: 0 }} />
      </TouchableOpacity>

      {error && <Text className="text-red-500 text-xs ml-1">{error}</Text>}

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <TouchableWithoutFeedback onPress={() => setOpen(false)}>
          <View className="flex-1 bg-black/40 justify-end">
            <TouchableWithoutFeedback>
              <View style={{ backgroundColor: isDark ? "#111827" : "#ffffff", paddingBottom: Math.max(insets.bottom, 16) }} className="rounded-t-3xl">
                {/* Handle bar */}
                <View className="items-center pt-3 pb-2">
                  <View className="w-10 h-1 bg-gray-300 dark:bg-gray-700 rounded-full" />
                </View>

                <Text className="text-gray-900 dark:text-gray-100 text-lg font-bold px-5 pb-3">
                  Select Category
                </Text>

                <FlatList
                  data={list}
                  keyExtractor={(item) => item.id.toString()}
                  style={{ maxHeight: Math.min(400, height * 0.5) }}
                  renderItem={({ item }) => (
                    <TouchableOpacity
                      className={`flex-row items-center gap-3 px-5 py-4 ${
                        value === item.id ? "bg-brand-50 dark:bg-gray-800" : ""
                      }`}
                      onPress={() => handleSelect(item)}
                      activeOpacity={0.7}
                    >
                      <View
                        className="w-10 h-10 rounded-full items-center justify-center"
                        style={{ backgroundColor: item.color + "22" }}
                      >
                        <CategoryIcon icon={item.icon} color={item.color} size={20} />
                      </View>
                      <Text className="flex-1 text-gray-800 dark:text-gray-200 font-medium">
                        {item.name}
                      </Text>
                      {value === item.id && (
                        <Text className="text-brand-600 dark:text-brand-400 font-bold">✓</Text>
                      )}
                    </TouchableOpacity>
                  )}
                />
              </View>
            </TouchableWithoutFeedback>
          </View>
        </TouchableWithoutFeedback>
      </Modal>
    </View>
  );
}
