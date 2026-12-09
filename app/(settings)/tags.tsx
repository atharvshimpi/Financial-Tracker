import { useState, useCallback, useEffect, useRef } from "react";
import {
  View, Text, FlatList, TouchableOpacity,
  Modal, TextInput, Alert, TouchableWithoutFeedback, Keyboard,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect } from "expo-router";
import { useColorScheme } from "nativewind";
import ReanimatedSwipeable, { type SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable";
import Animated, { useAnimatedStyle, interpolate, type SharedValue } from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";
import { getTags, insertTag, deleteTag, updateTag } from "@/db/queries";
import type { Tag } from "@/db/schema";

const COLORS = [
  "#ef4444","#f97316","#eab308","#22c55e","#14b8a6",
  "#3b82f6","#8b5cf6","#ec4899","#6b7280",
];

function DeleteAction({ drag, onPress }: { drag: SharedValue<number>; onPress: () => void }) {
  const style = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(drag.value, [-80, -40], [1, 0.7], "clamp") }],
    opacity: interpolate(drag.value, [-72, -40], [1, 0], "clamp"),
  }));
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.85} className="bg-red-500 w-20 rounded-2xl items-center justify-center ml-2">
      <Animated.View style={style} className="items-center gap-1">
        <Ionicons name="trash-outline" size={22} color="#ffffff" />
        <Text className="text-white text-xs font-bold">Delete</Text>
      </Animated.View>
    </TouchableOpacity>
  );
}

function TagRow({
  tag, onDelete, onEdit,
}: {
  tag: Tag;
  onDelete: (tag: Tag) => void;
  onEdit: (tag: Tag) => void;
}) {
  const swipeRef = useRef<SwipeableMethods>(null);

  function confirmDelete() {
    swipeRef.current?.close();
    Alert.alert("Delete Tag", `Delete "${tag.name}"?`, [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => onDelete(tag) },
    ]);
  }

  return (
    <ReanimatedSwipeable
      ref={swipeRef}
      friction={2}
      rightThreshold={40}
      renderRightActions={(_, drag) => (
        <DeleteAction drag={drag} onPress={confirmDelete} />
      )}
    >
      <TouchableOpacity
        onLongPress={() => onEdit(tag)}
        delayLongPress={400}
        activeOpacity={0.85}
        className="bg-white dark:bg-gray-900 rounded-2xl px-4 py-3 flex-row items-center gap-3 border border-gray-100 dark:border-gray-800"
      >
        <View className="w-8 h-8 rounded-full" style={{ backgroundColor: tag.color }} />
        <Text className="flex-1 text-gray-800 dark:text-gray-200 font-medium">{tag.name}</Text>
      </TouchableOpacity>
    </ReanimatedSwipeable>
  );
}

export default function TagsScreen() {
  const insets = useSafeAreaInsets();
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const [tags, setTags] = useState<Tag[]>([]);
  const [modalVisible, setModalVisible] = useState(false);
  const [editingTag, setEditingTag] = useState<Tag | null>(null);
  const [newName, setNewName] = useState("");
  const [newColor, setNewColor] = useState(COLORS[3]);
  const [saving, setSaving] = useState(false);
  const [kbHeight, setKbHeight] = useState(0);

  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", (e) => setKbHeight(e.endCoordinates.height));
    const hide = Keyboard.addListener("keyboardDidHide", () => setKbHeight(0));
    return () => { show.remove(); hide.remove(); };
  }, []);

  useFocusEffect(
    useCallback(() => {
      getTags().then(setTags);
    }, [])
  );

  function openAdd() {
    setEditingTag(null);
    setNewName("");
    setNewColor(COLORS[3]);
    setModalVisible(true);
  }

  function openEdit(tag: Tag) {
    setEditingTag(tag);
    setNewName(tag.name);
    setNewColor(tag.color);
    setModalVisible(true);
  }

  function closeModal() {
    setModalVisible(false);
    setEditingTag(null);
    setNewName("");
    setNewColor(COLORS[3]);
  }

  async function handleSave() {
    const name = newName.trim();
    if (!name) return;
    if (tags.some((t) => t.id !== editingTag?.id && t.name.toLowerCase() === name.toLowerCase())) {
      Alert.alert("Tag exists", "A tag with this name already exists.");
      return;
    }
    setSaving(true);
    try {
      if (editingTag) {
        await updateTag(editingTag.id, { name, color: newColor });
        setTags((prev) =>
          prev.map((t) => (t.id === editingTag.id ? { ...t, name, color: newColor } : t))
        );
      } else {
        const created = await insertTag({ name, color: newColor });
        setTags((prev) => [...prev, created]);
      }
      closeModal();
    } catch (e) {
      Alert.alert("Error", "Could not save tag. Please try again.");
      console.error(e);
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(tag: Tag) {
    try {
      await deleteTag(tag.id);
      setTags((prev) => prev.filter((t) => t.id !== tag.id));
    } catch (e) {
      Alert.alert("Error", "Could not delete tag. Please try again.");
      console.error(e);
    }
  }

  return (
    <SafeAreaView className="flex-1 bg-gray-50 dark:bg-gray-950" edges={["bottom"]}>
      <FlatList
        data={tags}
        keyExtractor={(item) => item.id.toString()}
        contentContainerClassName="p-4 gap-2"
        showsVerticalScrollIndicator={false}
        renderItem={({ item }) => (
          <TagRow tag={item} onDelete={handleDelete} onEdit={openEdit} />
        )}
        ListEmptyComponent={
          <View className="items-center py-16 gap-3">
            <View className="w-20 h-20 rounded-full bg-brand-50 dark:bg-brand-900/20 items-center justify-center">
              <Ionicons name="pricetag-outline" size={36} color="#15803d" />
            </View>
            <Text className="text-gray-600 dark:text-gray-400 font-semibold">No tags yet</Text>
            <Text className="text-gray-400 dark:text-gray-500 text-sm text-center px-8">
              Tags help you filter and group transactions
            </Text>
          </View>
        }
      />

      {/* FAB */}
      <TouchableOpacity
        style={{ position: "absolute", bottom: 32 + insets.bottom, right: 24 }}
        className="bg-brand-600 w-14 h-14 rounded-full items-center justify-center shadow-lg"
        onPress={openAdd}
        activeOpacity={0.85}
      >
        <Text className="text-white text-3xl leading-none">+</Text>
      </TouchableOpacity>

      {/* Add / Edit modal */}
      <Modal visible={modalVisible} transparent animationType="slide" onRequestClose={closeModal}>
        <TouchableWithoutFeedback onPress={closeModal}>
          <View className="flex-1 bg-black/40 justify-end">
            <TouchableWithoutFeedback>
              <View
                style={{ paddingBottom: 24 + insets.bottom, marginBottom: kbHeight, backgroundColor: isDark ? "#111827" : "#ffffff" }}
                className="rounded-t-3xl pt-6 px-6 gap-4"
              >
                <View className="items-center">
                  <View className="w-10 h-1 bg-gray-300 dark:bg-gray-700 rounded-full mb-2" />
                  <Text className="text-gray-900 dark:text-gray-100 text-lg font-bold">
                    {editingTag ? "Edit Tag" : "New Tag"}
                  </Text>
                </View>

                <TextInput
                  className="bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-2xl px-4 h-12 text-gray-900 dark:text-gray-100"
                  placeholder="Tag name"
                  placeholderTextColor="#6b7280"
                  value={newName}
                  onChangeText={setNewName}
                  maxLength={20}
                  autoFocus
                />

                <View className="flex-row flex-wrap gap-2">
                  {COLORS.map((c) => (
                    <TouchableOpacity
                      key={c}
                      onPress={() => setNewColor(c)}
                      className="w-8 h-8 rounded-full items-center justify-center"
                      style={{ backgroundColor: c }}
                    >
                      {newColor === c && <Text className="text-white text-xs font-bold">✓</Text>}
                    </TouchableOpacity>
                  ))}
                </View>

                <TouchableOpacity
                  onPress={handleSave}
                  disabled={saving || !newName.trim()}
                  className="bg-brand-600 rounded-2xl py-3 items-center"
                >
                  <Text className="text-white font-bold">
                    {saving ? "Saving…" : editingTag ? "Save Changes" : "Add Tag"}
                  </Text>
                </TouchableOpacity>
              </View>
            </TouchableWithoutFeedback>
          </View>
        </TouchableWithoutFeedback>
      </Modal>
    </SafeAreaView>
  );
}
