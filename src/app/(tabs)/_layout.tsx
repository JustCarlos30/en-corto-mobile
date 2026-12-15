// La barra de abajo: solo tres íconos (Chat, Feed y Finanzas), sin texto y
// ligera. El chat con tu equipo es la casa; todo lo demás está en el menú de la
// izquierda (botón ☰ del chat o deslizar desde el borde) o se pide en el chat.
// «/mas» sigue existiendo como ruta (enlaces viejos) pero ya no es pestaña.
import { router } from "expo-router";
import { Tabs } from "expo-router/js-tabs";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { TABS, type TabName } from "../../lib/navigation";
import { useUnreadAlerts } from "../../state/alerts";
import { loadBusinessKind } from "../../state/business";
import { onboarding, useOnboardingPending } from "../../state/onboarding";
import { colors, themed } from "../../theme/tokens";
import { AppDrawer, useEdgeSwipe } from "../../ui/AppDrawer";
import { Icon, type IconName } from "../../ui/Icon";
import { DemoBanner } from "../../ui/rows";
import { Text } from "../../ui/Text";

export const unstable_settings = { anchor: "chat" };

function TabIcon({
  name,
  focused,
  badge,
}: {
  name: IconName;
  focused: boolean;
  badge: number;
}) {
  return (
    <View style={[s.pill, focused && s.pillOn]}>
      <Icon
        name={name}
        size={focused ? 24 : 22}
        color={focused ? colors.ink : colors.ink3}
      />
      {focused ? <View style={s.dot} /> : null}
      {badge > 0 ? (
        <View style={s.badge}>
          <Text style={s.badgeText}>{badge > 9 ? "9+" : String(badge)}</Text>
        </View>
      ) : null}
    </View>
  );
}

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  const unread = useUnreadAlerts();
  // Recién dada de alta: «Listo» se muestra una vez (la marca está guardada en
  // el teléfono, así que también si cerró la app antes de verla).
  const welcome = useOnboardingPending();
  const [checked, setChecked] = useState(false);
  useEffect(() => {
    void onboarding.load().finally(() => setChecked(true));
    void loadBusinessKind();
  }, []);
  useEffect(() => {
    if (welcome) router.replace("/bienvenida");
  }, [welcome]);
  const edge = useEdgeSwipe();
  if (welcome || !checked) return null;
  const badgeFor = (name: TabName) => (name === "feed" ? unread : 0);
  return (
    <View
      style={{ flex: 1, paddingTop: insets.top, backgroundColor: colors.bg }}
      {...edge}
    >
      <DemoBanner />
      <Tabs
        backBehavior="initialRoute"
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: colors.bg },
          tabBarShowLabel: false,
          tabBarStyle: {
            backgroundColor: colors.bg,
            borderTopWidth: 0,
            elevation: 0,
            height: 54 + insets.bottom,
            paddingBottom: insets.bottom + 4,
            paddingTop: 6,
          },
          tabBarItemStyle: { minHeight: 44 },
          tabBarActiveTintColor: colors.ink,
          tabBarInactiveTintColor: colors.ink2,
        }}
      >
        {TABS.map((t) => {
          const badge = badgeFor(t.name);
          return (
            <Tabs.Screen
              key={t.name}
              name={t.name}
              options={{
                title: t.title,
                tabBarAccessibilityLabel:
                  badge > 0 ? `${t.title}, ${badge} nuevos` : t.title,
                tabBarIcon: ({ focused }) => (
                  <TabIcon name={t.icon} focused={focused} badge={badge} />
                ),
              }}
            />
          );
        })}
        {/* «/» lleva al chat y «/mas» al menú de siempre; no son pestañas. */}
        <Tabs.Screen name="index" options={{ href: null }} />
        <Tabs.Screen name="mas" options={{ href: null }} />
      </Tabs>
      <AppDrawer />
    </View>
  );
}

const s = themed(() =>
  StyleSheet.create({
    pill: {
      width: 48,
      height: 40,
      alignItems: "center",
      justifyContent: "center",
    },
    pillOn: {},
    dot: {
      position: "absolute",
      bottom: 0,
      width: 5,
      height: 5,
      borderRadius: 3,
      backgroundColor: colors.accentText,
    },
    badge: {
      position: "absolute",
      top: -4,
      right: 6,
      minWidth: 18,
      height: 18,
      borderRadius: 9,
      paddingHorizontal: 4,
      backgroundColor: colors.danger,
      alignItems: "center",
      justifyContent: "center",
    },
    badgeText: { color: colors.bg, fontSize: 11, fontWeight: "700" },
  }),
);
