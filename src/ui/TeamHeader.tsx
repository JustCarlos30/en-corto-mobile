// Arriba del chat: el menú a la izquierda y, al centro, UN agente: el que está
// actuando (lib/active-agent.ts). Si varios tienen algo se turnan cada pocos
// segundos con un fundido; con «reducir movimiento» el cambio es directo.
// Debajo, una línea en su voz. Tocar al agente abre «Actividad del equipo».
import { router, useIsFocused } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Animated, Easing, Pressable, StyleSheet, View } from "react-native";
import {
  type ActiveAgent,
  agentVoice,
  othersHint,
  shouldRotate,
} from "../lib/active-agent";
import { agentById } from "../lib/agents";
import { colors, themed } from "../theme/tokens";
import { MenuButton } from "./AppDrawer";
import { LiveAgent } from "./LiveAgent";
import { NATIVE_DRIVER, useReducedMotion } from "./motion";
import { Text } from "./Text";

const TURN_MS = 3600;

export function TeamHeader({
  agents,
  hop = 0,
}: {
  agents: readonly ActiveAgent[];
  /** Cambia para que el agente al centro dé un saltito (un like, un pago). */
  hop?: number;
}) {
  const focused = useIsFocused();
  const reduce = useReducedMotion();
  const [turn, setTurn] = useState(0);
  const rotate = shouldRotate(agents);

  useEffect(() => {
    if (!rotate || !focused) return;
    const t = setInterval(() => setTurn((n) => n + 1), TURN_MS);
    return () => clearInterval(t);
  }, [rotate, focused]);

  const current = (rotate ? agents[turn % agents.length] : agents[0]) ??
    agents[0] ?? {
      id: "en-corto" as const,
      reason: "listo" as const,
      pending: 0,
    };
  const key = `${current.id}-${current.reason}`;

  // Fundido y escala al cambiar de agente.
  const fade = useRef(new Animated.Value(1)).current;
  const first = useRef(true);
  // biome-ignore lint/correctness/useExhaustiveDependencies: corre al cambiar de agente.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (reduce) {
      fade.setValue(1);
      return;
    }
    fade.setValue(0);
    Animated.timing(fade, {
      toValue: 1,
      duration: 380,
      easing: Easing.out(Easing.back(1.6)),
      useNativeDriver: NATIVE_DRIVER,
    }).start();
  }, [key]);

  const line = agentVoice(current);
  const hint = othersHint(agents);
  const working = current.reason !== "listo";
  const name = agentById(current.id).name;

  return (
    <View style={s.wrap}>
      <MenuButton />
      <Pressable
        onPress={() => router.push("/historial")}
        accessibilityRole="button"
        accessibilityLabel={`${name}. ${line}${hint ? `. Y ${hint.slice(1)} más con algo` : ""}`}
        accessibilityHint="Abre la actividad de tu equipo"
        style={({ pressed }) => [s.center, pressed && s.pressed]}
      >
        <Animated.View style={[s.face, { opacity: fade }]}>
          <LiveAgent
            key={current.id}
            id={current.id}
            size={30}
            motion={working ? "working" : "idle"}
            hop={hop}
            paused={!focused}
            mood={current.reason === "cobro" ? "yacayo" : undefined}
            background={colors.bg}
          />
        </Animated.View>
        <Animated.View style={[s.words, { opacity: fade }]}>
          <Text style={s.name} numberOfLines={1}>
            {name}
          </Text>
          <Text
            style={s.line}
            numberOfLines={1}
            accessibilityLiveRegion="polite"
          >
            {line}
          </Text>
        </Animated.View>
        {current.pending > 0 ? (
          <View style={s.count}>
            <Text style={s.countText}>{current.pending}</Text>
          </View>
        ) : null}
      </Pressable>
    </View>
  );
}

const s = themed(() =>
  StyleSheet.create({
    wrap: {
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 6,
      paddingTop: 6,
      paddingBottom: 6,
      borderBottomWidth: 1,
      borderBottomColor: colors.line,
    },
    center: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      minHeight: 48,
      paddingHorizontal: 6,
      borderRadius: 12,
    },
    pressed: { backgroundColor: colors.surface },
    face: { width: 32, alignItems: "center" },
    words: { flex: 1, minWidth: 0 },
    name: { color: colors.ink, fontSize: 15, fontWeight: "700" },
    line: { color: colors.ink3, fontSize: 13 },
    // Lo por aprobar: una cuenta discreta a la derecha.
    count: {
      minWidth: 24,
      height: 24,
      borderRadius: 12,
      paddingHorizontal: 8,
      backgroundColor: colors.accent,
      alignItems: "center",
      justifyContent: "center",
    },
    countText: { color: colors.accentInk, fontSize: 12, fontWeight: "700" },
  }),
);
