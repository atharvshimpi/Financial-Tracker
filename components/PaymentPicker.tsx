import { View, Text, TouchableOpacity } from "react-native";
import { Ionicons } from "@expo/vector-icons";

type PaymentMethod = "cash" | "upi" | "credit_card";

const OPTIONS: { value: PaymentMethod; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { value: "cash",        label: "Cash", icon: "cash-outline"           },
  { value: "upi",         label: "UPI",  icon: "phone-portrait-outline" },
  { value: "credit_card", label: "Card", icon: "card-outline"           },
];

type Props = {
  value: PaymentMethod;
  onChange: (v: PaymentMethod) => void;
};

export function PaymentPicker({ value, onChange }: Props) {
  return (
    <View className="gap-1">
      <Text className="text-gray-600 dark:text-gray-400 text-sm font-medium">Payment Method</Text>
      <View className="flex-row gap-2">
        {OPTIONS.map((opt) => {
          const active = value === opt.value;
          return (
            <TouchableOpacity
              key={opt.value}
              className={`flex-1 py-3 rounded-2xl items-center border-2 ${
                active
                  ? "bg-brand-600 border-brand-600"
                  : "bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-700"
              }`}
              onPress={() => onChange(opt.value)}
              activeOpacity={0.8}
            >
              <Ionicons name={opt.icon} size={22} color={active ? "#ffffff" : "#6b7280"} />
              <Text className={`text-xs font-semibold mt-1 ${active ? "text-white" : "text-gray-600 dark:text-gray-300"}`}>
                {opt.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}
