import { useState, useCallback, useRef, useEffect } from "react";
import {
  View, Text, TextInput, TouchableOpacity,
  ScrollView, KeyboardAvoidingView, Platform, Switch, Alert,
} from "react-native";
import { router, useFocusEffect } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useForm, Controller, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import { transactionSchema, type TransactionFormValues } from "@/lib/validations";
import {
  insertTransaction,
  getCategories,
  advanceRecurringNextDue,
  deleteAppNotification,
} from "@/db/queries";
import { scheduleRecurringNotification } from "@/lib/notifications";
import { addFrequency, toLocalDateStr } from "@/lib/dates";
import { useEditStore, type RecurringLogSource } from "@/stores/edit-store";
import { useNotificationsStore } from "@/stores/notifications-store";
import type { Category } from "@/db/schema";
import { useVoiceInput } from "@/hooks/use-voice-input";
import { parseVoiceTranscript, CATEGORY_KEYWORD_MAP } from "@/lib/voiceParser";
import { Ionicons } from "@expo/vector-icons";
import { TypeToggle } from "@/components/TypeToggle";
import { AmountInput } from "@/components/AmountInput";
import { DateField } from "@/components/DateField";
import { CategoryPicker } from "@/components/CategoryPicker";
import { PaymentPicker } from "@/components/PaymentPicker";
import { TagSelector } from "@/components/TagSelector";
import { RecurringSchedulePicker } from "@/components/RecurringSchedulePicker";

function getDefaultValues(): TransactionFormValues {
  return {
    name: "",
    amount: "",
    type: "expense",
    categoryId: undefined,
    paymentMethod: "upi",
    tagIds: [],
    notes: "",
    transactionDate: new Date(),
    isRecurring: false,
    recurringFrequency: undefined,
    recurringNextDue: undefined,
  };
}

export default function AddTransactionScreen() {
  const [saving, setSaving] = useState(false);
  const [categories, setCategories] = useState<Category[]>([]);
  const [lastTranscript, setLastTranscript] = useState("");
  const [focusKey, setFocusKey] = useState(0);
  const scrollRef = useRef<ScrollView>(null);
  const recurringSourceRef = useRef<RecurringLogSource | null>(null);

  const {
    control,
    handleSubmit,
    reset,
    watch,
    setValue,
    getValues,
    formState: { errors },
  } = useForm<TransactionFormValues>({
    // Cast needed: our form type allows categoryId=undefined before selection
    // while the Zod schema enforces it must be a number on submit.
    resolver: zodResolver(transactionSchema) as Resolver<TransactionFormValues>,
    defaultValues: getDefaultValues(),
  });

  const type = watch("type");
  const isRecurring = watch("isRecurring");
  const recurringFrequency = watch("recurringFrequency");

  // Auto-set schedule defaults when recurring is first toggled on
  useEffect(() => {
    if (isRecurring && !recurringFrequency) {
      setValue("recurringFrequency", "monthly");
      setValue("recurringNextDue", toLocalDateStr(addFrequency(new Date(), "monthly")));
    }
  }, [isRecurring, recurringFrequency, setValue]);

  useFocusEffect(useCallback(() => {
    getCategories().then(setCategories);
    setFocusKey((k) => k + 1);
    const editState = useEditStore.getState();
    const tmpl = editState.template;
    if (tmpl) {
      reset({
        type: tmpl.type,
        amount: tmpl.amount.toString(),
        name: tmpl.name,
        transactionDate: new Date(),
        categoryId: tmpl.categoryId,
        paymentMethod: tmpl.paymentMethod,
        tagIds: tmpl.tagIds,
        notes: tmpl.notes ?? "",
        isRecurring: tmpl.isRecurring,
        recurringFrequency: tmpl.recurringFrequency ?? undefined,
        recurringNextDue: tmpl.recurringNextDue ?? undefined,
      });
      recurringSourceRef.current = editState.recurringSource;
      editState.setTemplate(null);
      editState.setRecurringSource(null);
    } else {
      scrollRef.current?.scrollTo({ y: 0, animated: false });
    }
  }, [reset]));

  const handleVoiceResult = useCallback((transcript: string) => {
    setLastTranscript(transcript);
    const parsed = parseVoiceTranscript(transcript);

    if (parsed.type) {
      setValue("type", parsed.type);
      setValue("categoryId", undefined);
    }
    if (parsed.amount)        setValue("amount", parsed.amount);
    if (parsed.name)          setValue("name", parsed.name);
    if (parsed.paymentMethod) setValue("paymentMethod", parsed.paymentMethod);

    if (parsed.categoryKeyword) {
      const effectiveType = parsed.type ?? getValues("type");
      const fragments = CATEGORY_KEYWORD_MAP[parsed.categoryKeyword] ?? [];
      const word = parsed.categoryKeyword.toLowerCase();
      const matched = categories.find((cat) => {
        if (cat.type !== effectiveType) return false;
        if (fragments.length > 0) return fragments.some((f) => cat.name.toLowerCase().includes(f));
        return cat.name.toLowerCase().includes(word);
      });
      if (matched) setValue("categoryId", matched.id);
    }
  }, [categories, setValue, getValues]);

  const { voiceState, startListening, stopListening } = useVoiceInput(handleVoiceResult);

  useFocusEffect(useCallback(() => {
    return () => stopListening();
  }, [stopListening]));

  async function onSubmit(data: TransactionFormValues) {
    setSaving(true);
    try {
      const tx = await insertTransaction(
        {
          name: data.name.trim(),
          amount: parseFloat(data.amount),
          type: data.type,
          categoryId: data.categoryId!, // guaranteed by Zod validation
          paymentMethod: data.paymentMethod,
          notes: data.notes?.trim() || null,
          transactionDate: data.transactionDate,
          isRecurring: data.isRecurring,
          recurringFrequency: data.isRecurring ? (data.recurringFrequency ?? null) : null,
          recurringNextDue: data.isRecurring ? (data.recurringNextDue ?? null) : null,
        },
        data.tagIds
      );

      if (data.isRecurring && data.recurringFrequency && data.recurringNextDue) {
        await scheduleRecurringNotification(tx.id, data.name.trim(), parseFloat(data.amount), data.recurringFrequency, data.recurringNextDue);
      }

      if (recurringSourceRef.current) {
        const src = recurringSourceRef.current;
        recurringSourceRef.current = null;
        if (src.frequency) {
          const newNextDue = await advanceRecurringNextDue(src.recurringTransactionId, src.frequency);
          if (newNextDue) {
            await scheduleRecurringNotification(src.recurringTransactionId, src.name, src.amount, src.frequency, newNextDue);
          }
        }
        if (src.notificationId !== undefined) {
          await deleteAppNotification(src.notificationId);
          await useNotificationsStore.getState().refreshUnreadCount();
        }
      }

      reset(getDefaultValues());
      setLastTranscript("");
      router.navigate("/(tabs)/transactions");
    } catch (e) {
      Alert.alert("Error", "Could not save transaction. Please try again.");
      console.error(e);
    } finally {
      setSaving(false);
    }
  }

  const accentColor = type === "income" ? "#16a34a" : "#ef4444";

  return (
    <SafeAreaView edges={["top"]} className="flex-1 bg-gray-50 dark:bg-gray-950">
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <ScrollView
          ref={scrollRef}
          className="flex-1"
          contentContainerClassName="p-4 gap-5 pb-10"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Header */}
          <View className="flex-row items-center justify-between">
            <Text className="text-gray-900 dark:text-gray-100 text-2xl font-bold flex-1 mr-3" numberOfLines={1}>
              New Transaction
            </Text>
            <View className="flex-row items-center gap-3 shrink-0">
              <TouchableOpacity
                onPress={voiceState === "listening" ? stopListening : startListening}
                className={`w-10 h-10 rounded-full items-center justify-center ${
                  voiceState === "listening" ? "bg-red-100 dark:bg-red-900/40" :
                  voiceState === "done"      ? "bg-green-100 dark:bg-green-900/40" :
                                              "bg-gray-100 dark:bg-gray-800"
                }`}
                activeOpacity={0.7}
              >
                <Ionicons
                  name={
                    voiceState === "listening" ? "stop-circle" :
                    voiceState === "done"      ? "checkmark-circle" : "mic-outline"
                  }
                  size={22}
                  color={
                    voiceState === "listening" ? "#ef4444" :
                    voiceState === "done"      ? "#16a34a" : "#6b7280"
                  }
                />
              </TouchableOpacity>
              <TouchableOpacity onPress={() => { reset(getDefaultValues()); setLastTranscript(""); recurringSourceRef.current = null; }}>
                <Text className="text-gray-400 dark:text-gray-500 text-sm" style={{ lineHeight: 20, paddingRight: 2 }}>Clear</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Voice transcript preview */}
          {lastTranscript ? (
            <View className="bg-gray-100 dark:bg-gray-800 rounded-2xl px-4 py-2.5 flex-row items-center gap-2">
              <Ionicons name="mic-outline" size={16} color="#9ca3af" />
              <Text className="text-gray-600 dark:text-gray-300 text-sm flex-1 italic" numberOfLines={2}>
                &ldquo;{lastTranscript}&rdquo;
              </Text>
              <TouchableOpacity onPress={() => setLastTranscript("")} hitSlop={8}>
                <Text className="text-gray-400 dark:text-gray-500 text-xs">✕</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          {/* Type toggle */}
          <Controller
            control={control}
            name="type"
            render={({ field }) => (
              <TypeToggle
                value={field.value}
                onChange={(v) => {
                  field.onChange(v);
                  setValue("categoryId", undefined as unknown as number);
                }}
              />
            )}
          />

          {/* Amount */}
          <Controller
            control={control}
            name="amount"
            render={({ field }) => (
              <AmountInput
                value={field.value}
                onChange={field.onChange}
                error={errors.amount?.message}
                type={type}
              />
            )}
          />

          {/* Name */}
          <View className="gap-1">
            <Text className="text-gray-600 dark:text-gray-400 text-sm font-medium">
              Transaction Name *
            </Text>
            <Controller
              control={control}
              name="name"
              render={({ field }) => (
                <TextInput
                  className={`bg-white dark:bg-gray-900 border-2 rounded-2xl px-4 h-14 text-gray-900 dark:text-gray-100 text-base ${
                    errors.name ? "border-red-400" : "border-gray-200 dark:border-gray-700"
                  }`}
                  placeholder="e.g. Lunch at Subway"
                  placeholderTextColor="#6b7280"
                  value={field.value}
                  onChangeText={field.onChange}
                  returnKeyType="next"
                />
              )}
            />
            {errors.name && (
              <Text className="text-red-500 text-xs ml-1">
                {errors.name.message}
              </Text>
            )}
          </View>

          {/* Category */}
          <Controller
            control={control}
            name="categoryId"
            render={({ field }) => (
              <CategoryPicker
                value={field.value}
                type={type}
                onChange={(id, name) => field.onChange(id)}
                error={errors.categoryId?.message}
              />
            )}
          />

          {/* Date */}
          <Controller
            control={control}
            name="transactionDate"
            render={({ field }) => (
              <DateField value={field.value} onChange={field.onChange} />
            )}
          />

          {/* Payment method */}
          <Controller
            control={control}
            name="paymentMethod"
            render={({ field }) => (
              <PaymentPicker value={field.value} onChange={field.onChange} />
            )}
          />

          {/* Tags */}
          <Controller
            control={control}
            name="tagIds"
            render={({ field }) => (
              <TagSelector
                selectedIds={field.value}
                onChange={field.onChange}
                refreshKey={focusKey}
              />
            )}
          />

          {/* Notes */}
          <View className="gap-1">
            <Text className="text-gray-600 dark:text-gray-400 text-sm font-medium">Notes</Text>
            <Controller
              control={control}
              name="notes"
              render={({ field }) => (
                <TextInput
                  className="bg-white dark:bg-gray-900 border-2 border-gray-200 dark:border-gray-700 rounded-2xl px-4 py-3 text-gray-900 dark:text-gray-100 text-base"
                  placeholder="Any extra details…"
                  placeholderTextColor="#6b7280"
                  value={field.value}
                  onChangeText={field.onChange}
                  multiline
                  numberOfLines={3}
                  textAlignVertical="top"
                  style={{ minHeight: 80 }}
                />
              )}
            />
          </View>

          {/* Recurring toggle */}
          <View className="flex-row items-center justify-between bg-white dark:bg-gray-900 border-2 border-gray-200 dark:border-gray-700 rounded-2xl px-4 py-3">
            <View>
              <Text className="text-gray-900 dark:text-gray-100 font-medium">Recurring</Text>
              <Text className="text-gray-500 dark:text-gray-400 text-xs mt-0.5">
                Mark if this repeats regularly
              </Text>
            </View>
            <Controller
              control={control}
              name="isRecurring"
              render={({ field }) => (
                <Switch
                  value={field.value}
                  onValueChange={(val) => {
                    field.onChange(val);
                    if (!val) {
                      setValue("recurringFrequency", undefined);
                      setValue("recurringNextDue", undefined);
                    }
                  }}
                  trackColor={{ false: "#e5e7eb", true: accentColor + "66" }}
                  thumbColor={field.value ? accentColor : "#9ca3af"}
                />
              )}
            />
          </View>

          {/* Recurring schedule (shown only when isRecurring is true) */}
          {isRecurring && (
            <RecurringSchedulePicker
              frequency={recurringFrequency}
              nextDue={watch("recurringNextDue")}
              onFrequencyChange={(f) => setValue("recurringFrequency", f)}
              onNextDueChange={(d) => setValue("recurringNextDue", d)}
            />
          )}

          {/* Submit */}
          <TouchableOpacity
            onPress={handleSubmit(onSubmit)}
            disabled={saving}
            className="rounded-2xl py-4 items-center mt-2"
            style={{ backgroundColor: accentColor }}
            activeOpacity={0.85}
          >
            <Text className="text-white text-lg font-bold">
              {saving ? "Saving…" : `Save ${type === "income" ? "Income" : "Expense"}`}
            </Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
