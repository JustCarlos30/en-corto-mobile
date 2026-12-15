// El menú de la izquierda: todo lo que no es la plática, con su nombre escrito.
// Se abre con el botón de arriba a la izquierda del chat o deslizando desde el
// borde izquierdo; se cierra tocando fuera, deslizando a la izquierda, con la
// X o con «atrás» de Android. Sin librerías nuevas: Animated + PanResponder.
import { router, usePathname } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  Animated,
  BackHandler,
  Easing,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { errorMessage } from "../api/errors";
import { drawerMenu } from "../lib/navigation";
import { useUnreadAlerts } from "../state/alerts";
import { useAuth } from "../state/auth";
import { useVocab } from "../state/business";
import { closeDrawer, openDrawer, useDrawerOpen } from "../state/drawer";
import { reopenFirstSteps, useFirstStepsPending } from "../state/first-steps";
import { colors, radius, themed } from "../theme/tokens";
import { AgentAvatar } from "./AgentAvatar";
import { Icon, type IconName } from "./Icon";
import { NATIVE_DRIVER, useReducedMotion } from "./motion";
import { Text } from "./Text";

/** Botón ☰ (arriba a la izquierda). */
export function MenuButton() {
  return (
    <Pressable
      onPress={openDrawer}
      accessibilityRole="button"
      accessibilityLabel="Abrir menú"
      accessibilityHint="Feed, finanzas, agenda, conectores, ajustes y más"
      hitSlop={6}
      style={({ pressed }) => [s.menuBtn, pressed && s.pressed]}
    >
      <Icon name="menu" size={24} color={colors.ink} />
    </Pressable>
  );
}

/** Un gesto que empieza en esta franja del borde puede abrir el menú. */
export const EDGE_ZONE = 24;

/** ¿Este movimiento es un deslizamiento horizontal desde el borde izquierdo? */
export function isEdgeSwipe(g: { x0: number; dx: number; dy: number }) {
  return g.x0 <= EDGE_ZONE && g.dx > 12 && Math.abs(g.dy) < g.dx / 2;
}

/**
 * Deslizar a la derecha desde el borde izquierdo abre el menú. Los manejadores
 * van en el contenedor de las pantallas (no en una franja encima): solo
 * reclaman el gesto cuando ya es un deslizamiento horizontal, así que un toque
 * o un scroll vertical en la primera columna llegan a su contenido. El borde
 * también lo usa el gesto «atrás» de Android; el botón ☰ es el camino seguro.
 */
export function useEdgeSwipe() {
  return useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => isEdgeSwipe(g),
      onPanResponderRelease: (_, g) => {
        if (g.dx > 40 || g.vx > 0.4) openDrawer();
      },
    }),
  ).current.panHandlers;
}

function Row({
  icon,
  label,
  help,
  active,
  soon,
  badge,
  onPress,
}: {
  icon: IconName;
  label: string;
  help?: string;
  active?: boolean;
  soon?: boolean;
  badge?: string;
  onPress?: () => void;
}) {
  return (
    <Pressable
      onPress={soon ? undefined : onPress}
      disabled={soon}
      accessibilityRole="button"
      accessibilityLabel={soon ? `${label}, próximamente` : label}
      accessibilityHint={soon ? undefined : help}
      accessibilityState={{ selected: active, disabled: soon }}
      style={({ pressed }) => [
        s.row,
        active && s.rowOn,
        pressed && !soon && s.pressed,
      ]}
    >
      <Icon
        name={icon}
        size={20}
        color={soon ? colors.ink3 : active ? colors.ink : colors.ink3}
      />
      <Text style={[s.label, soon && s.soon, active && s.labelOn]}>
        {label}
      </Text>
      {soon ? <Text style={s.tag}>Próximamente</Text> : null}
      {badge ? <Text style={s.badge}>{badge}</Text> : null}
    </Pressable>
  );
}

export function AppDrawer() {
  const open = useDrawerOpen();
  const reduce = useReducedMotion();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const panelW = Math.min(320, Math.round(width * 0.84));
  const x = useRef(new Animated.Value(0)).current;
  const [mounted, setMounted] = useState(open);
  const path = usePathname();
  const v = useVocab();
  const unread = useUnreadAlerts();
  // «Primeros pasos» vuelve desde aquí mientras falte algún paso.
  const firstSteps = useFirstStepsPending();
  const { logout } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) setMounted(true);
    const done = () => {
      if (!open) setMounted(false);
    };
    if (reduce) {
      x.setValue(open ? 1 : 0);
      done();
      return;
    }
    Animated.timing(x, {
      toValue: open ? 1 : 0,
      duration: open ? 240 : 180,
      easing: open ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
      useNativeDriver: NATIVE_DRIVER,
    }).start(done);
  }, [open, reduce, x]);

  useEffect(() => {
    if (!open) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      closeDrawer();
      return true;
    });
    return () => sub.remove();
  }, [open]);

  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => g.dx < -10 && Math.abs(g.dy) < 24,
      onPanResponderRelease: (_, g) => {
        if (g.dx < -40 || g.vx < -0.4) closeDrawer();
      },
    }),
  ).current;

  if (!mounted) return null;

  const go = (href: string) => {
    closeDrawer();
    router.push(href as never);
  };

  async function exit() {
    setBusy(true);
    setError(null);
    try {
      closeDrawer();
      await logout();
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Animated.View style={[s.scrim, { opacity: x }]}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={closeDrawer}
          accessibilityRole="button"
          accessibilityLabel="Cerrar menú"
        />
      </Animated.View>
      <Animated.View
        {...pan.panHandlers}
        accessibilityViewIsModal
        style={[
          s.panel,
          {
            width: panelW,
            paddingTop: insets.top + 8,
            paddingBottom: insets.bottom,
            transform: [
              {
                translateX: x.interpolate({
                  inputRange: [0, 1],
                  outputRange: [-panelW - 8, 0],
                }),
              },
            ],
          },
        ]}
      >
        <View style={s.head}>
          <View style={s.brand}>
            <AgentAvatar id="en-corto" size={26} background={colors.bg} />
            <Text style={s.brandText}>En Corto</Text>
          </View>
          <Pressable
            onPress={closeDrawer}
            accessibilityRole="button"
            accessibilityLabel="Cerrar menú"
            style={({ pressed }) => [s.menuBtn, pressed && s.pressed]}
          >
            <Icon name="cerrar" size={22} color={colors.ink2} />
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={s.list}>
          <Row
            icon="chat"
            label="Chat"
            active={path === "/chat" || path === "/"}
            onPress={() => {
              closeDrawer();
              router.navigate("/chat");
            }}
          />
          {firstSteps ? (
            <Row
              icon="palomita"
              label="Primeros pasos"
              help="Lo que falta para que tu equipo trabaje por ti."
              onPress={() => {
                closeDrawer();
                reopenFirstSteps();
                router.navigate("/chat");
              }}
            />
          ) : null}
          {drawerMenu(v).map((sec) => (
            <View key={sec.title} style={s.section}>
              <Text style={s.sectionTitle}>{sec.title}</Text>
              {sec.items.map((it) => {
                const base = it.href?.split("?")[0];
                return (
                  <Row
                    key={it.label}
                    icon={it.icon}
                    label={it.label}
                    help={it.help}
                    soon={!it.href}
                    active={!!base && path === base}
                    badge={
                      it.href === "/avisos" && unread > 0
                        ? String(unread)
                        : undefined
                    }
                    onPress={it.href ? () => go(it.href as string) : undefined}
                  />
                );
              })}
            </View>
          ))}
          <View style={s.section}>
            {error ? <Text style={s.error}>{error}</Text> : null}
            <Row
              icon="salir"
              label={busy ? "Cerrando sesión…" : "Cerrar sesión"}
              onPress={exit}
            />
          </View>
        </ScrollView>
      </Animated.View>
    </View>
  );
}

const s = themed(() =>
  StyleSheet.create({
    menuBtn: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: "center",
      justifyContent: "center",
    },
    pressed: { backgroundColor: colors.surface2 },
    scrim: {
      position: "absolute",
      left: 0,
      right: 0,
      top: 0,
      bottom: 0,
      backgroundColor: "rgba(0,0,0,0.5)",
    },
    panel: {
      position: "absolute",
      left: 0,
      top: 0,
      bottom: 0,
      backgroundColor: colors.bg,
      borderRightWidth: 1,
      borderRightColor: colors.line,
    },
    head: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingLeft: 18,
      paddingRight: 8,
      paddingBottom: 6,
    },
    brand: { flexDirection: "row", alignItems: "center", gap: 10 },
    brandText: { color: colors.ink, fontSize: 17, fontWeight: "700" },
    list: { paddingHorizontal: 10, paddingBottom: 24 },
    // Secciones separadas por aire, sin líneas ni mayúsculas.
    section: { marginTop: 18 },
    sectionTitle: {
      color: colors.ink3,
      fontSize: 13,
      paddingHorizontal: 12,
      paddingBottom: 4,
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: 14,
      minHeight: 44,
      paddingHorizontal: 12,
      borderRadius: 10,
    },
    rowOn: { backgroundColor: colors.surface },
    label: { flex: 1, color: colors.ink2, fontSize: 16 },
    labelOn: { color: colors.ink, fontWeight: "600" },
    soon: { color: colors.ink3 },
    tag: {
      color: colors.ink3,
      fontSize: 11,
      fontWeight: "600",
      borderWidth: 1,
      borderColor: colors.line,
      borderRadius: radius.pill,
      paddingHorizontal: 8,
      paddingVertical: 2,
    },
    badge: {
      color: colors.bg,
      backgroundColor: colors.danger,
      fontSize: 11,
      fontWeight: "700",
      borderRadius: 9,
      minWidth: 18,
      textAlign: "center",
      paddingHorizontal: 5,
      overflow: "hidden",
    },
    error: { color: colors.danger, fontSize: 13, paddingHorizontal: 12 },
  }),
);
