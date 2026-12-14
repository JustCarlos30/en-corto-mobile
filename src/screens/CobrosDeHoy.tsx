import { StyleSheet, Text, View } from "react-native";
import { colors } from "../theme/tokens";

// Solo presenta lo que entregue la API. Las reglas (solo el banco confirma un
// pago, nada se envía sin el sí del operador) viven en el backend.
export function CobrosDeHoy() {
  return (
    <View style={styles.page}>
      <Text style={styles.title} accessibilityRole="header">
        Cobros de hoy
      </Text>
      <View style={styles.empty}>
        <Text style={styles.emptyTitle}>Todavía no hay cobros hoy.</Text>
        <Text style={styles.emptyText}>
          Cuando el banco confirme un pago lo verás aquí con su «¡Ya cayó!».
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, paddingHorizontal: 20, paddingTop: 28 },
  title: {
    color: colors.ink,
    fontSize: 34,
    fontWeight: "600",
    letterSpacing: -0.5,
    marginBottom: 20,
  },
  empty: {
    backgroundColor: colors.surface,
    borderColor: colors.line,
    borderWidth: 1,
    borderRadius: 16,
    paddingVertical: 32,
    paddingHorizontal: 20,
  },
  emptyTitle: { color: colors.ink, fontSize: 18, fontWeight: "600" },
  emptyText: { color: colors.ink2, fontSize: 16, lineHeight: 24, marginTop: 6 },
});
