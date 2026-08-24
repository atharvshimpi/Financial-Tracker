import { View, Text, TextInput } from "react-native";

type Props = {
  value: string;
  onChange: (v: string) => void;
  error?: string;
  type: "income" | "expense";
};

export function AmountInput({ value, onChange, error, type }: Props) {
  const accentColor = type === "income" ? "#16a34a" : "#ef4444";

  return (
    <View className="gap-1">
      <Text className="text-gray-600 dark:text-gray-400 text-sm font-medium">Amount *</Text>
      <View
        className={`flex-row items-center bg-white dark:bg-gray-900 border-2 rounded-2xl px-4 h-14 ${
          error ? "border-red-400" : "border-gray-200 dark:border-gray-700"
        }`}
        style={!error ? { borderColor: accentColor } : undefined}
      >
        <Text style={{ color: accentColor }} className="text-2xl font-bold mr-2">
          ₹
        </Text>
        <TextInput
          className="flex-1 text-gray-900 dark:text-gray-100 text-2xl font-bold"
          style={{ paddingVertical: 0 }}
          placeholder="0.00"
          placeholderTextColor="#6b7280"
          keyboardType="decimal-pad"
          includeFontPadding={false}
          textAlignVertical="center"
          value={value}
          onChangeText={(text) => {
            const cleaned = text.replace(/[^0-9.]/g, "");
            const parts = cleaned.split(".");
            if (parts.length > 2) return;
            if (parts[1]?.length > 2) return;
            onChange(cleaned);
          }}
          returnKeyType="done"
        />
      </View>
      {error && <Text className="text-red-500 text-xs ml-1">{error}</Text>}
    </View>
  );
}
