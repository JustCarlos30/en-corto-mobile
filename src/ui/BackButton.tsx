// Flecha de volver con área táctil de 44 × 44 (la del encabezado nativo mide 30).
import { router } from "expo-router";
import { Pressable, StyleSheet } from "react-native";
import { colors, themed } from "../theme/tokens";
import { Icon } from "./Icon";

export function BackButton({ canGoBack }: { canGoBack?: boolean }) {
  if (!canGoBack) return null;
  return (
    <Pressable
      onPress={() => router.back()}
      accessibilityRole="button"
      accessibilityLabel="Volver"
      style={s.btn}
    >
      <Icon name="volver" size={22} color={colors.ink} />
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
  }),
);
