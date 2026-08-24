import { Ionicons } from "@expo/vector-icons";

type Props = {
  icon: string | null;
  color: string;
  size?: number;
};

// Ionicons names are kebab-case ASCII. Emoji contain non-ASCII code points.
function isIoniconName(s: string): boolean {
  return /^[a-z0-9-]+$/.test(s);
}

export function CategoryIcon({ icon, color, size = 20 }: Props) {
  if (!icon || !isIoniconName(icon)) {
    return <Ionicons name="grid-outline" size={size} color={color} />;
  }
  return <Ionicons name={icon as any} size={size} color={color} />;
}
