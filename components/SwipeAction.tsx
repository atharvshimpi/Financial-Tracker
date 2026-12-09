import { Text, TouchableOpacity } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Animated, { useAnimatedStyle, interpolate, type SharedValue } from "react-native-reanimated";

type Props = {
  drag: SharedValue<number>;
  onPress: () => void;
  label?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  bgClassName?: string;
};

export function SwipeAction({
  drag,
  onPress,
  label = "Delete",
  icon = "trash-outline",
  bgClassName = "bg-red-500",
}: Props) {
  const style = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(drag.value, [-80, -40], [1, 0.7], "clamp") }],
    opacity: interpolate(drag.value, [-72, -40], [1, 0], "clamp"),
  }));

  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.85}
      className={`${bgClassName} w-20 rounded-2xl items-center justify-center ml-2`}
    >
      <Animated.View style={style} className="items-center gap-1">
        <Ionicons name={icon} size={22} color="#ffffff" />
        <Text className="text-white text-xs font-bold" style={{ lineHeight: 18 }}>
          {label}
        </Text>
      </Animated.View>
    </TouchableOpacity>
  );
}
