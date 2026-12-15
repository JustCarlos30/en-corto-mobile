// La barra de abajo: cuatro lugares. El chat con tu equipo es la casa; lo demás
// (agenda, pacientes, por aprobar, ajustes…) se pide en el chat o está en «Más».
import { router } from "expo-router";
import { Tabs } from "expo-router/js-tabs";
import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { TABS, type TabName } from "../../lib/navigation";
import { useUnreadAlerts } from "../../state/alerts";
import { useOnboardingPending } from "../../state/onboarding";
import { colors, themed } from "../../theme/tokens";
import { Icon, type IconName } from "../../ui/Icon";
import { DemoBanner } from "../../ui/rows";
import { Text } from "../../ui/Text";

export const unstable_settings = { initialRouteName: "chat" };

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
        size={22}
        color={focused ? colors.accentInk : colors.ink2}
      />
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
  // Recién dada de alta: la plática sigue con la cuenta bancaria y el calendario.
  const welcome = useOnboardingPending();
  useEffect(() => {
    if (welcome) router.replace("/bienvenida");
  }, [welcome]);
  if (welcome) return null;
  const badgeFor = (name: TabName) => (name === "feed" ? unread : 0);
  return (
    <View
      style={{ flex: 1, paddingTop: insets.top, backgroundColor: colors.bg }}
    >
      <DemoBanner />
      <Tabs
        backBehavior="initialRoute"
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: colors.bg },
          tabBarStyle: {
            backgroundColor: colors.bg,
            borderTopColor: colors.line,
            height: 66 + insets.bottom,
            paddingBottom: insets.bottom + 6,
            paddingTop: 6,
          },
          tabBarActiveTintColor: colors.ink,
          tabBarInactiveTintColor: colors.ink2,
          tabBarLabelStyle: s.label,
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
        {/* «/» lleva al chat; no es una pestaña. */}
        <Tabs.Screen name="index" options={{ href: null }} />
      </Tabs>
    </View>
  );
}

const s = themed(() =>
  StyleSheet.create({
    pill: {
      width: 56,
      height: 30,
      borderRadius: 15,
      alignItems: "center",
      justifyContent: "center",
    },
    pillOn: { backgroundColor: colors.accent },
    label: {
      fontFamily: "HankenGrotesk_600SemiBold",
      fontSize: 12,
      marginTop: 2,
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
