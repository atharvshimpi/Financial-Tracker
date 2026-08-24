import { View, Text, TouchableOpacity } from "react-native";

type Props = {
  value: "income" | "expense";
  onChange: (v: "income" | "expense") => void;
};

export function TypeToggle({ value, onChange }: Props) {
  return (
    <View className="flex-row bg-gray-100 dark:bg-gray-800 rounded-2xl p-1">
      <TouchableOpacity
        className={`flex-1 py-3 rounded-xl items-center ${
          value === "expense" ? "bg-red-500" : "bg-gray-100 dark:bg-gray-800"
        }`}
        onPress={() => onChange("expense")}
        activeOpacity={0.8}
      >
        <Text
          className={`font-bold text-sm ${
            value === "expense" ? "text-white" : "text-gray-400 dark:text-gray-500"
          }`}
        >
          📉  Expense
        </Text>
      </TouchableOpacity>

      <TouchableOpacity
        className={`flex-1 py-3 rounded-xl items-center ${
          value === "income" ? "bg-brand-600" : "bg-gray-100 dark:bg-gray-800"
        }`}
        onPress={() => onChange("income")}
        activeOpacity={0.8}
      >
        <Text
          className={`font-bold text-sm ${
            value === "income" ? "text-white" : "text-gray-400 dark:text-gray-500"
          }`}
        >
          📈  Income
        </Text>
      </TouchableOpacity>
    </View>
  );
}
