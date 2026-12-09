import { useState, useCallback, useEffect, useRef, memo, useMemo } from "react";
import {
  View, Text, SectionList, TouchableOpacity, ScrollView,
  Modal, TextInput, Alert, TouchableWithoutFeedback, Keyboard,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect } from "expo-router";
import { useColorScheme } from "nativewind";
import ReanimatedSwipeable, { type SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable";
import Animated, {
  useAnimatedStyle, interpolate, type SharedValue,
  useSharedValue, withRepeat, withTiming,
} from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";
import {
  getCategories,
  insertCategory,
  deleteCategory,
  deleteCategoryAndReassign,
  getTransactionCountByCategory,
  updateCategory,
} from "@/db/queries";
import { CategoryIcon } from "@/components/CategoryIcon";
import type { Category } from "@/db/schema";

const COLORS = [
  "#ef4444","#f97316","#eab308","#22c55e","#14b8a6",
  "#3b82f6","#8b5cf6","#ec4899","#6b7280","#0ea5e9",
];

const ICONS: (keyof typeof Ionicons.glyphMap)[] = [
  "cart-outline", "restaurant-outline", "fast-food-outline", "cafe-outline",
  "car-outline", "bus-outline", "airplane-outline", "bicycle-outline",
  "home-outline", "construct-outline", "flash-outline", "water-outline",
  "medical-outline", "fitness-outline", "heart-outline", "paw-outline",
  "school-outline", "book-outline", "briefcase-outline", "laptop-outline",
  "game-controller-outline", "film-outline", "musical-notes-outline", "gift-outline",
  "cash-outline", "wallet-outline", "card-outline", "trending-up-outline",
  "shirt-outline", "cut-outline", "phone-portrait-outline", "earth-outline",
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

const CategoryRow = memo(function CategoryRow({
  cat, onDelete, onEdit,
}: {
  cat: Category;
  onDelete: (cat: Category) => void;
  onEdit: (cat: Category) => void;
}) {
  const swipeRef = useRef<SwipeableMethods>(null);

  function handleDeleteTap() {
    swipeRef.current?.close();
    onDelete(cat);
  }

  return (
    <ReanimatedSwipeable
      ref={swipeRef}
      friction={2}
      rightThreshold={40}
      renderRightActions={(_, drag) => (
        <DeleteAction drag={drag} onPress={handleDeleteTap} />
      )}
    >
      <TouchableOpacity
        onLongPress={() => onEdit(cat)}
        delayLongPress={400}
        activeOpacity={0.85}
        className="bg-white dark:bg-gray-900 rounded-2xl px-4 py-3 flex-row items-center gap-3 border border-gray-100 dark:border-gray-800"
      >
        <View
          className="w-10 h-10 rounded-full items-center justify-center"
          style={{ backgroundColor: cat.color + "22" }}
        >
          <CategoryIcon icon={cat.icon} color={cat.color} size={20} />
        </View>
        <Text className="flex-1 text-gray-800 dark:text-gray-200 font-medium">{cat.name}</Text>
      </TouchableOpacity>
    </ReanimatedSwipeable>
  );
});

const ItemSeparator = () => <View className="h-2" />;
const SectionSeparator = () => <View className="h-2" />;

function SkeletonRow({ opacity, width }: { opacity: SharedValue<number>; width: number }) {
  const animStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <Animated.View
      style={animStyle}
      className="bg-white dark:bg-gray-900 rounded-2xl px-4 py-3 flex-row items-center gap-3 border border-gray-100 dark:border-gray-800"
    >
      <View className="w-10 h-10 rounded-full bg-gray-200 dark:bg-gray-700" />
      <View className="h-4 rounded-full bg-gray-200 dark:bg-gray-700" style={{ width: `${width}%` }} />
    </Animated.View>
  );
}

const SKELETON_EXPENSE = [62, 45, 55, 50, 68, 48, 58, 52];
const SKELETON_INCOME  = [55, 45, 60, 50, 48, 65];

function SkeletonList() {
  const opacity = useSharedValue(1);
  useEffect(() => {
    opacity.value = withRepeat(withTiming(0.35, { duration: 700 }), -1, true);
  }, []);
  return (
    <ScrollView className="flex-1" contentContainerClassName="p-4" showsVerticalScrollIndicator={false}>
      <Text className="text-gray-500 dark:text-gray-400 text-xs font-bold uppercase tracking-wider px-1 pt-2 pb-2">
        Expense Categories
      </Text>
      <View className="gap-2">
        {SKELETON_EXPENSE.map((w, i) => <SkeletonRow key={i} opacity={opacity} width={w} />)}
      </View>
      <Text className="text-gray-500 dark:text-gray-400 text-xs font-bold uppercase tracking-wider px-1 pt-4 pb-2">
        Income Categories
      </Text>
      <View className="gap-2">
        {SKELETON_INCOME.map((w, i) => <SkeletonRow key={i} opacity={opacity} width={w} />)}
      </View>
      <View className="h-24" />
    </ScrollView>
  );
}

export default function CategoriesScreen() {
  const insets = useSafeAreaInsets();
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalVisible, setModalVisible] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [newName, setNewName] = useState("");
  const [newType, setNewType] = useState<"income" | "expense">("expense");
  const [newColor, setNewColor] = useState(COLORS[0]);
  const [newIcon, setNewIcon] = useState<keyof typeof Ionicons.glyphMap>("cart-outline");
  const [saving, setSaving] = useState(false);
  const [kbHeight, setKbHeight] = useState(0);

  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", (e) => setKbHeight(e.endCoordinates.height));
    const hide = Keyboard.addListener("keyboardDidHide", () => setKbHeight(0));
    return () => { show.remove(); hide.remove(); };
  }, []);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      getCategories().then((data) => {
        setCategories(data);
        setLoading(false);
      });
    }, [])
  );

  function openAdd() {
    setEditingCategory(null);
    setNewName("");
    setNewType("expense");
    setNewColor(COLORS[0]);
    setNewIcon("cart-outline");
    setModalVisible(true);
  }

  const openEdit = useCallback((cat: Category) => {
    setEditingCategory(cat);
    setNewName(cat.name);
    setNewColor(cat.color);
    setNewIcon((cat.icon as keyof typeof Ionicons.glyphMap) ?? "cart-outline");
    setModalVisible(true);
  }, []);

  function closeModal() {
    setModalVisible(false);
    setEditingCategory(null);
    setNewName("");
    setNewIcon("cart-outline");
    setNewColor(COLORS[0]);
  }

  async function handleSave() {
    const name = newName.trim();
    if (!name) return;
    const targetType = editingCategory ? editingCategory.type : newType;
    if (
      categories.some(
        (c) => c.id !== editingCategory?.id && c.type === targetType && c.name.toLowerCase() === name.toLowerCase()
      )
    ) {
      Alert.alert("Category exists", "A category with this name already exists.");
      return;
    }
    setSaving(true);
    try {
      if (editingCategory) {
        await updateCategory(editingCategory.id, { name, color: newColor, icon: newIcon });
        setCategories((prev) =>
          prev.map((c) =>
            c.id === editingCategory.id ? { ...c, name, color: newColor, icon: newIcon } : c
          )
        );
      } else {
        const created = await insertCategory({ name, type: newType, color: newColor, icon: newIcon, isDefault: false });
        setCategories((prev) => [...prev, created]);
      }
      closeModal();
    } catch (e) {
      Alert.alert("Error", "Could not save category. Please try again.");
      console.error(e);
    } finally {
      setSaving(false);
    }
  }

  const handleDelete = useCallback(async (cat: Category) => {
    try {
      const txCount = await getTransactionCountByCategory(cat.id);
      if (txCount === 0) {
        Alert.alert("Delete Category", `Delete "${cat.name}"?`, [
          { text: "Cancel", style: "cancel" },
          {
            text: "Delete",
            style: "destructive",
            onPress: async () => {
              try {
                await deleteCategory(cat.id);
                setCategories((prev) => prev.filter((c) => c.id !== cat.id));
              } catch (e) {
                Alert.alert("Error", "Could not delete category. Please try again.");
                console.error(e);
              }
            },
          },
        ]);
        return;
      }

      const fallbackName = cat.type === "expense" ? "Miscellaneous" : "Other Income";
      const sameType = categories.filter((c) => c.type === cat.type && c.id !== cat.id);
      const fallback = sameType.find((c) => c.name === fallbackName) ?? sameType[0];

      if (!fallback) {
        Alert.alert(
          "Cannot Delete",
          `"${cat.name}" is used by ${txCount} transaction${txCount === 1 ? "" : "s"} and is the only ${cat.type} category.`
        );
        return;
      }

      Alert.alert(
        "Category in Use",
        `"${cat.name}" is used by ${txCount} transaction${txCount === 1 ? "" : "s"}. Move them to "${fallback.name}" and delete this category?`,
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Move & Delete",
            style: "destructive",
            onPress: async () => {
              try {
                await deleteCategoryAndReassign(cat.id, fallback.id);
                setCategories((prev) => prev.filter((c) => c.id !== cat.id));
              } catch (e) {
                Alert.alert("Error", "Could not reassign and delete category. Please try again.");
                console.error(e);
              }
            },
          },
        ]
      );
    } catch (e) {
      Alert.alert("Error", "Could not check category usage. Please try again.");
      console.error(e);
    }
  }, [categories]);

  const sections = useMemo(() => [
    { title: "Expense Categories", data: categories.filter((c) => c.type === "expense") },
    { title: "Income Categories",  data: categories.filter((c) => c.type === "income") },
  ], [categories]);

  const renderItem = useCallback(({ item }: { item: Category }) => (
    <CategoryRow cat={item} onDelete={handleDelete} onEdit={openEdit} />
  ), [handleDelete, openEdit]);

  const renderSectionHeader = useCallback(({ section: { title } }: { section: { title: string } }) => (
    <Text className="text-gray-500 dark:text-gray-400 text-xs font-bold uppercase tracking-wider px-1 pt-2 pb-2">
      {title}
    </Text>
  ), []);

  return (
    <SafeAreaView className="flex-1 bg-gray-50 dark:bg-gray-950" edges={["bottom"]}>
      {loading ? (
        <SkeletonList />
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(item) => item.id.toString()}
          contentContainerClassName="p-4"
          showsVerticalScrollIndicator={false}
          renderItem={renderItem}
          renderSectionHeader={renderSectionHeader}
          ItemSeparatorComponent={ItemSeparator}
          SectionSeparatorComponent={SectionSeparator}
          ListFooterComponent={<View className="h-24" />}
        />
      )}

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
                    {editingCategory ? "Edit Category" : "New Category"}
                  </Text>
                </View>

                {/* Type toggle — only shown when adding */}
                {!editingCategory && (
                  <View className="flex-row bg-gray-100 dark:bg-gray-800 rounded-2xl p-1">
                    {(["expense", "income"] as const).map((t) => (
                      <TouchableOpacity
                        key={t}
                        className={`flex-1 py-2 rounded-xl items-center ${
                          newType === t
                            ? t === "expense" ? "bg-red-500" : "bg-brand-600"
                            : ""
                        }`}
                        onPress={() => setNewType(t)}
                      >
                        <Text className={`font-semibold capitalize text-sm ${newType === t ? "text-white" : "text-gray-500 dark:text-gray-400"}`}>
                          {t}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                )}

                <TextInput
                  className="bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-2xl px-4 h-12 text-gray-900 dark:text-gray-100"
                  placeholder="Category name"
                  placeholderTextColor="#6b7280"
                  value={newName}
                  onChangeText={setNewName}
                  maxLength={30}
                />

                <View className="gap-1.5">
                  <Text className="text-gray-500 dark:text-gray-400 text-xs font-medium px-1">Icon</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} className="-mx-1">
                    <View className="flex-row gap-2 px-1">
                      {ICONS.map((icon) => {
                        const active = newIcon === icon;
                        return (
                          <TouchableOpacity
                            key={icon}
                            onPress={() => setNewIcon(icon)}
                            className="w-11 h-11 rounded-full items-center justify-center"
                            style={{ backgroundColor: active ? newColor + "33" : isDark ? "#1f2937" : "#f3f4f6" }}
                            activeOpacity={0.7}
                          >
                            <Ionicons name={icon} size={22} color={active ? newColor : "#6b7280"} />
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </ScrollView>
                </View>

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
                    {saving ? "Saving…" : editingCategory ? "Save Changes" : "Add Category"}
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
