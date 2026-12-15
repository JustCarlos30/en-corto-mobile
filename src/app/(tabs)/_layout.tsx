import { router } from "expo-router";
import { Tabs } from "expo-router/js-tabs";
import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useOnboardingPending } from "../../state/onboarding";
import { colors } from "../../theme/tokens";
import { DemoBanner } from "../../ui/rows";
import { Text } from "../../ui/Text";

// Pestañas solo con texto: cortas y legibles, sin íconos que adivinar.
function TabLabel({ label, focused }: { label: string; focused: boolean }) {
  return (
    <View style={[s.tab, focused && s.tabOn]}>
      <Text style={[s.tabText, focused && s.tabTextOn]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const TABS: { name: string; title: string }[] = [
  { name: "index", title: "Hoy" },
  { name: "planes", title: "Por aprobar" },
  { name: "chat", title: "Chat" },
  { name: "cobros", title: "Cobros" },
  { name: "pacientes", title: "Pacientes" },
  { name: "ajustes", title: "Ajustes" },
];

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  // Recién dada de alta: primero la bienvenida (cuenta bancaria y calendario).
  const welcome = useOnboardingPending();
  useEffect(() => {
    if (welcome) router.replace("/bienvenida");
  }, [welcome]);
  if (welcome) return null;
  return (
    <View
      style={{ flex: 1, paddingTop: insets.top, backgroundColor: colors.bg }}
    >
      <DemoBanner />
      <Tabs
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: colors.bg },
          tabBarStyle: {
            backgroundColor: colors.bg,
            borderTopColor: colors.line,
            height: 58 + insets.bottom,
            paddingBottom: insets.bottom,
          },
          tabBarIconStyle: { display: "none" },
        }}
      >
        {TABS.map((t) => (
          <Tabs.Screen
            key={t.name}
            name={t.name}
            options={{
              title: t.title,
              tabBarAccessibilityLabel: t.title,
              tabBarLabel: ({ focused }) => (
                <TabLabel label={t.title} focused={focused} />
              ),
            }}
          />
        ))}
      </Tabs>
    </View>
  );
}

const s = StyleSheet.create({
  tab: { paddingHorizontal: 6, paddingVertical: 6, borderRadius: 999 },
  tabOn: { backgroundColor: colors.surface },
  tabText: { color: colors.ink3, fontSize: 12, fontWeight: "600" },
  tabTextOn: { color: colors.accent },
});
