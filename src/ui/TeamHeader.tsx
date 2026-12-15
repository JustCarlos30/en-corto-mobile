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
import { colors, radius, themed } from "../theme/tokens";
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
        <View style={s.stage}>
          <Animated.View
            style={{
              opacity: fade,
              transform: [
                {
                  scale: fade.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0.7, 1],
                  }),
                },
              ],
            }}
          >
            <View style={[s.halo, working && s.haloOn]}>
              <LiveAgent
                key={current.id}
                id={current.id}
                size={42}
                motion={working ? "working" : "idle"}
                hop={hop}
                paused={!focused}
                mood={current.reason === "cobro" ? "yacayo" : undefined}
                background={working ? colors.accentSoft : colors.surface}
              />
            </View>
          </Animated.View>
          {current.pending > 0 ? (
            <View style={s.count}>
              <Text style={s.countText}>{current.pending}</Text>
            </View>
          ) : null}
          {hint ? (
            <View style={s.more}>
              <Text style={s.moreText}>{hint}</Text>
            </View>
          ) : null}
        </View>
        <Animated.View style={{ opacity: fade }}>
          <Text
            style={[s.line, working && s.lineBusy]}
            numberOfLines={1}
            accessibilityLiveRegion="polite"
          >
            {line}
          </Text>
        </Animated.View>
      </Pressable>
      <View style={s.side} />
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
    side: { width: 44 },
    center: {
      flex: 1,
      alignItems: "center",
      gap: 2,
      borderRadius: radius.surface,
      paddingVertical: 2,
      minHeight: 44,
    },
    pressed: { backgroundColor: colors.surface },
    stage: { alignItems: "center", justifyContent: "center" },
    halo: {
      padding: 6,
      borderRadius: radius.pill,
      borderWidth: 2,
      borderColor: colors.line,
      backgroundColor: colors.surface,
    },
    haloOn: {
      borderColor: colors.accentText,
      backgroundColor: colors.accentSoft,
    },
    count: {
      position: "absolute",
      top: -4,
      right: -10,
      minWidth: 20,
      height: 20,
      borderRadius: 10,
      paddingHorizontal: 5,
      backgroundColor: colors.accent,
      alignItems: "center",
      justifyContent: "center",
    },
    countText: { color: colors.accentInk, fontSize: 11, fontWeight: "700" },
    more: {
      position: "absolute",
      bottom: -2,
      right: -16,
      borderRadius: 9,
      paddingHorizontal: 5,
      paddingVertical: 1,
      backgroundColor: colors.surface2,
      borderWidth: 1,
      borderColor: colors.line,
    },
    moreText: { color: colors.ink2, fontSize: 10, fontWeight: "700" },
    line: {
      color: colors.ink3,
      fontSize: 13,
      textAlign: "center",
      paddingHorizontal: 4,
    },
    lineBusy: { color: colors.accentText, fontWeight: "600" },
  }),
);
