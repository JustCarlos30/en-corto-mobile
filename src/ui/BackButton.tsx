// Flecha de volver con área táctil de 44 × 44 (la del encabezado nativo mide 30).
import { router } from "expo-router";
import { Pressable, StyleSheet } from "react-native";
import { colors, themed } from "../theme/tokens";
import { Text } from "./Text";

export function BackButton({ canGoBack }: { canGoBack?: boolean }) {
  if (!canGoBack) return null;
  return (
    <Pressable
      onPress={() => router.back()}
      accessibilityRole="button"
      accessibilityLabel="Volver"
      style={s.btn}
    >
      <Text style={s.arrow}>←</Text>
    </Pressable>
  );
}

const s = themed(() =>
  StyleSheet.create({
    btn: {
      width: 44,
      height: 44,
      alignItems: "center",
      justifyContent: "center",
      marginLeft: 4,
    },
    arrow: { color: colors.ink, fontSize: 26, lineHeight: 30 },
  }),
);
