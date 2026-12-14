import { StatusBar } from "expo-status-bar";
import { StyleSheet, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { CobrosDeHoy } from "./screens/CobrosDeHoy";
import { colors } from "./theme/tokens";

export function App() {
  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.shell}>
        <View style={styles.hdr}>
          <Text style={styles.brand}>En Corto</Text>
          <View style={styles.dot} />
        </View>
        <CobrosDeHoy />
        <StatusBar style="light" />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  shell: { flex: 1, backgroundColor: colors.bg },
  hdr: {
    flexDirection: "row",
    alignItems: "center",
    height: 56,
    paddingHorizontal: 20,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  brand: { color: colors.ink, fontSize: 20, fontWeight: "600" },
  dot: {
    width: 7,
    height: 7,
    marginLeft: 5,
    borderRadius: 4,
    backgroundColor: colors.accent,
  },
});
