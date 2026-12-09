import { useState, useEffect } from "react";
import {
  View, Text, TextInput, TouchableOpacity,
  ScrollView, KeyboardAvoidingView, Platform, Switch, Alert,
} from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useForm, Controller, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import { transactionSchema, type TransactionFormValues } from "@/lib/validations";
import { updateTransaction } from "@/db/queries";
import { cancelRecurringNotification, scheduleRecurringNotification } from "@/lib/notifications";
import { addFrequency, toLocalDateStr } from "@/lib/dates";
import { useEditStore } from "@/stores/edit-store";
import { TypeToggle } from "@/components/TypeToggle";
import { AmountInput } from "@/components/AmountInput";
import { DateField } from "@/components/DateField";
import { CategoryPicker } from "@/components/CategoryPicker";
import { PaymentPicker } from "@/components/PaymentPicker";
import { TagSelector } from "@/components/TagSelector";
import { RecurringSchedulePicker } from "@/components/RecurringSchedulePicker";

export default function EditTransactionScreen() {
  const pending = useEditStore((s) => s.pending);
  const setPending = useEditStore((s) => s.setPending);
  const [saving, setSaving] = useState(false);

  const {
    control,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useForm<TransactionFormValues>({
    resolver: zodResolver(transactionSchema) as Resolver<TransactionFormValues>,
    defaultValues: pending
      ? {
          name: pending.name,
          amount: pending.amount.toString(),
          type: pending.type,
          categoryId: pending.categoryId,
          paymentMethod: pending.paymentMethod,
          tagIds: pending.tagIds,
          notes: pending.notes ?? "",
          transactionDate: new Date(pending.transactionDate),
          isRecurring: pending.isRecurring,
          recurringFrequency: pending.recurringFrequency ?? undefined,
          recurringNextDue: pending.recurringNextDue ?? undefined,
        }
      : {
          name: "", amount: "", type: "expense",
          categoryId: undefined,
          paymentMethod: "upi", tagIds: [], notes: "",
          transactionDate: new Date(), isRecurring: false,
          recurringFrequency: undefined, recurringNextDue: undefined,
        },
  });

  const type = watch("type");
  const isRecurring = watch("isRecurring");
  const recurringFrequency = watch("recurringFrequency");
  const accentColor = type === "income" ? "#16a34a" : "#ef4444";

  useEffect(() => {
    if (!pending) {
      router.back();
    }
  }, [pending]);

  useEffect(() => {
    return () => setPending(null);
  }, [setPending]);

  // On mount: fill defaults if transaction was recurring but had no schedule set
  useEffect(() => {
    if (pending?.isRecurring && !pending?.recurringFrequency) {
      setValue("recurringFrequency", "monthly");
      setValue("recurringNextDue", toLocalDateStr(addFrequency(new Date(), "monthly")));
    }
  }, [pending, setValue]);

  // Auto-set schedule defaults if recurring is toggled on with no frequency yet
  useEffect(() => {
    if (isRecurring && !recurringFrequency) {
      setValue("recurringFrequency", "monthly");
      setValue("recurringNextDue", toLocalDateStr(addFrequency(new Date(), "monthly")));
    }
  }, [isRecurring, recurringFrequency, setValue]);

  if (!pending) return null;

  async function onSubmit(data: TransactionFormValues) {
    if (!pending) return;
    setSaving(true);
    try {
      await updateTransaction(
        pending.id,
        {
          name: data.name.trim(),
          amount: parseFloat(data.amount),
          type: data.type,
          categoryId: data.categoryId!,
          paymentMethod: data.paymentMethod,
          notes: data.notes?.trim() || null,
          transactionDate: data.transactionDate,
          isRecurring: data.isRecurring,
          recurringFrequency: data.isRecurring ? (data.recurringFrequency ?? null) : null,
          recurringNextDue: data.isRecurring ? (data.recurringNextDue ?? null) : null,
        },
        data.tagIds
      );

      await cancelRecurringNotification(pending.id);
      if (data.isRecurring && data.recurringFrequency && data.recurringNextDue) {
        await scheduleRecurringNotification(pending.id, data.name.trim(), parseFloat(data.amount), data.recurringFrequency, data.recurringNextDue);
      }

      setPending(null);
      router.back();
    } catch (e) {
      Alert.alert("Error", "Could not update transaction. Please try again.");
      console.error(e);
    } finally {
      setSaving(false);
    }
  }

  return (
    <SafeAreaView className="flex-1 bg-gray-50 dark:bg-gray-950" edges={["bottom"]}>
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <ScrollView
          className="flex-1"
          contentContainerClassName="p-4 gap-5 pb-10"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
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
            <Text className="text-gray-600 dark:text-gray-400 text-sm font-medium">Transaction Name *</Text>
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
              <Text className="text-red-500 text-xs ml-1">{errors.name.message}</Text>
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
                onChange={(id) => field.onChange(id)}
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
              <TagSelector selectedIds={field.value} onChange={field.onChange} />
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
              <Text className="text-gray-500 dark:text-gray-400 text-xs mt-0.5">Mark if this repeats regularly</Text>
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

          {/* Recurring schedule */}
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
              {saving ? "Saving…" : `Update ${type === "income" ? "Income" : "Expense"}`}
            </Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
