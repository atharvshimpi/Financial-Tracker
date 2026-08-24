import { useState, useEffect } from "react";
import { View, Text, TouchableOpacity, TextInput, Alert } from "react-native";
import { useColorScheme } from "nativewind";
import { getTags, insertTag } from "@/db/queries";
import type { Tag } from "@/db/schema";

const TAG_COLORS = [
  "#ef4444","#f97316","#eab308","#22c55e",
  "#14b8a6","#3b82f6","#8b5cf6","#ec4899","#6b7280",
];

type Props = {
  selectedIds: number[];
  onChange: (ids: number[]) => void;
  refreshKey?: number;
};

export function TagSelector({ selectedIds, onChange, refreshKey }: Props) {
  const [tags, setTags] = useState<Tag[]>([]);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [newColor, setNewColor] = useState(TAG_COLORS[3]);
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";

  useEffect(() => {
    loadTags();
  }, [refreshKey]);

  async function loadTags() {
    const result = await getTags();
    setTags(result);
  }

  function toggleTag(id: number) {
    if (selectedIds.includes(id)) {
      onChange(selectedIds.filter((t) => t !== id));
    } else {
      onChange([...selectedIds, id]);
    }
  }

  async function handleCreate() {
    const name = newName.trim();
    if (!name) return;
    if (tags.some((t) => t.name.toLowerCase() === name.toLowerCase())) {
      Alert.alert("Tag exists", "A tag with this name already exists.");
      return;
    }
    const created = await insertTag({ name, color: newColor });
    setTags((prev) => [...prev, created]);
    onChange([...selectedIds, created.id]);
    setNewName("");
    setCreating(false);
  }

  return (
    <View className="gap-2">
      <Text className="text-gray-600 dark:text-gray-400 text-sm font-medium">Tags</Text>

      <View className="flex-row flex-wrap gap-2">
        {tags.map((tag) => {
          const selected = selectedIds.includes(tag.id);
          return (
            <TouchableOpacity
              key={tag.id}
              onPress={() => toggleTag(tag.id)}
              className="px-3 py-1.5 rounded-full border-2 flex-row items-center gap-1"
              style={{
                backgroundColor: selected ? tag.color + "22" : (isDark ? "#1f2937" : "#f9fafb"),
                borderColor: selected ? tag.color : (isDark ? "#374151" : "#e5e7eb"),
              }}
              activeOpacity={0.7}
            >
              {selected && (
                <Text style={{ color: tag.color }} className="text-xs font-bold">
                  ✓
                </Text>
              )}
              <Text
                style={{ color: selected ? tag.color : (isDark ? "#9ca3af" : "#6b7280") }}
                className="text-sm font-medium"
              >
                {tag.name}
              </Text>
            </TouchableOpacity>
          );
        })}

        {!creating && (
          <TouchableOpacity
            onPress={() => setCreating(true)}
            className="px-3 py-1.5 rounded-full border-2 border-dashed border-gray-300 dark:border-gray-600"
            activeOpacity={0.7}
          >
            <Text className="text-gray-400 dark:text-gray-500 text-sm">+ New tag</Text>
          </TouchableOpacity>
        )}
      </View>

      {creating && (
        <View className="bg-gray-50 dark:bg-gray-800 rounded-2xl p-3 gap-3">
          <TextInput
            className="bg-white dark:bg-gray-700 border border-gray-200 dark:border-gray-600 rounded-xl px-3 py-2 text-gray-900 dark:text-gray-100"
            placeholder="Tag name"
            placeholderTextColor="#6b7280"
            value={newName}
            onChangeText={setNewName}
            autoFocus
            maxLength={20}
            returnKeyType="done"
            onSubmitEditing={handleCreate}
          />

          <View className="flex-row flex-wrap gap-2">
            {TAG_COLORS.map((c) => (
              <TouchableOpacity
                key={c}
                onPress={() => setNewColor(c)}
                className="w-7 h-7 rounded-full items-center justify-center"
                style={{ backgroundColor: c }}
              >
                {newColor === c && (
                  <Text className="text-white text-xs font-bold">✓</Text>
                )}
              </TouchableOpacity>
            ))}
          </View>

          <View className="flex-row gap-2">
            <TouchableOpacity
              onPress={() => { setCreating(false); setNewName(""); }}
              className="flex-1 py-2 rounded-xl border border-gray-300 dark:border-gray-600 items-center"
            >
              <Text className="text-gray-600 dark:text-gray-300 font-medium">Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={handleCreate}
              className="flex-1 py-2 rounded-xl bg-brand-600 items-center"
            >
              <Text className="text-white font-medium">Add Tag</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </View>
  );
}
