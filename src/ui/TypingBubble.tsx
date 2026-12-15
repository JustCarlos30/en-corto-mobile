// «Tu equipo está escribiendo»: una burbuja con tres puntos que suben y bajan y
// el agente que trabaja al lado. Se ve desde que ella manda hasta que llega la
// respuesta (o falla). Con «reducir movimiento» los puntos quedan quietos.
import { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";
import { type AgentId, agentById } from "../lib/agents";
import { colors, radius, themed } from "../theme/tokens";
import { LiveAgent } from "./LiveAgent";
import { NATIVE_DRIVER, useReducedMotion } from "./motion";

export function TypingDots({ color }: { color?: string }) {
  const reduce = useReducedMotion();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduce) return;
    const a = Animated.loop(
      Animated.timing(v, {
        toValue: 1,
        duration: 1100,
        easing: Easing.linear,
        useNativeDriver: NATIVE_DRIVER,
      }),
    );
    a.start();
    return () => a.stop();
  }, [reduce, v]);
  return (
    <View style={s.dots}>
      {[0, 1, 2].map((i) => {
        const at = i * 0.18;
        const style = reduce
          ? { opacity: 0.4 + i * 0.25 }
          : {
              opacity: v.interpolate({
                inputRange: [0, at, at + 0.2, at + 0.4, 1],
                outputRange: [0.35, 0.35, 1, 0.35, 0.35],
              }),
              transform: [
                {
                  translateY: v.interpolate({
                    inputRange: [0, at, at + 0.2, at + 0.4, 1],
                    outputRange: [0, 0, -4, 0, 0],
                  }),
                },
              ],
            };
        return (
          <Animated.View
            key={i}
            style={[s.dot, color ? { backgroundColor: color } : null, style]}
          />
        );
      })}
    </View>
  );
}

export function TypingBubble({ agent = "en-corto" }: { agent?: AgentId }) {
  const name = agentById(agent).name;
  return (
    <View
      style={s.row}
      accessible
      accessibilityLabel={`${name} está escribiendo`}
      accessibilityLiveRegion="polite"
    >
      <LiveAgent id={agent} size={30} motion="working" background={colors.bg} />
      <View style={s.bubble}>
        <TypingDots />
      </View>
    </View>
  );
}

const s = themed(() =>
  StyleSheet.create({
    row: {
      flexDirection: "row",
      alignItems: "flex-end",
      gap: 8,
      paddingVertical: 4,
    },
    bubble: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.line,
      borderRadius: radius.bubble,
      borderBottomLeftRadius: 3,
      paddingHorizontal: 14,
      paddingVertical: 12,
    },
    dots: { flexDirection: "row", gap: 5, alignItems: "center", height: 10 },
    dot: {
      width: 7,
      height: 7,
      borderRadius: 4,
      backgroundColor: colors.ink2,
    },
  }),
);
