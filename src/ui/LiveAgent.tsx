// Un personaje con un poco de vida, con los mismos dibujos de AgentAvatar.
// - en espera: respira despacio;
// - trabajando: un gesto suyo (la nube teclea, La Agenda hojea, la campana de
//   El Recordatorio se mece, El Banco sella, Memoria guarda, Quién es quién
//   busca);
// - reacciona: un saltito (al dar un like o cuando cae un pago).
// Un solo valor animado por personaje, con driver nativo; se detiene si
// `paused` (fuera de pantalla) y con «reducir movimiento» queda quieto.
import { useEffect, useRef } from "react";
import { Animated, Easing, type StyleProp, type ViewStyle } from "react-native";
import type { AgentId } from "../lib/agents";
import { AgentAvatar, type FaceName, type PaletteName } from "./AgentAvatar";
import { NATIVE_DRIVER, useReducedMotion } from "./motion";

export type AgentMotion = "idle" | "working" | "still";

const WORK_MS: Record<AgentId, number> = {
  "en-corto": 520,
  agenda: 900,
  recordatorio: 700,
  banco: 1100,
  memoria: 1000,
  quien: 1300,
};

function workStyle(id: AgentId, v: Animated.Value) {
  const wave = (a: number, b: number) =>
    v.interpolate({ inputRange: [0, 0.5, 1], outputRange: [a, b, a] });
  switch (id) {
    case "en-corto":
      return {
        transform: [{ translateY: wave(0, -3) }, { scale: wave(1, 1.03) }],
      };
    case "agenda":
      return {
        transform: [
          { perspective: 300 },
          {
            rotateY: v.interpolate({
              inputRange: [0, 0.5, 1],
              outputRange: ["0deg", "-28deg", "0deg"],
            }),
          },
        ],
      };
    case "recordatorio":
      return {
        transform: [
          {
            rotate: v.interpolate({
              inputRange: [0, 0.25, 0.75, 1],
              outputRange: ["0deg", "14deg", "-14deg", "0deg"],
            }),
          },
        ],
      };
    case "banco":
      return {
        transform: [
          {
            translateY: v.interpolate({
              inputRange: [0, 0.15, 0.3, 1],
              outputRange: [0, 4, 0, 0],
            }),
          },
          {
            scaleY: v.interpolate({
              inputRange: [0, 0.15, 0.3, 1],
              outputRange: [1, 0.9, 1, 1],
            }),
          },
        ],
      };
    case "memoria":
      return { transform: [{ scale: wave(1, 1.08) }] };
    default:
      return {
        transform: [
          {
            rotate: v.interpolate({
              inputRange: [0, 0.25, 0.75, 1],
              outputRange: ["0deg", "-8deg", "8deg", "0deg"],
            }),
          },
          { translateX: wave(0, 1.5) },
        ],
      };
  }
}

export function LiveAgent({
  id,
  size = 44,
  motion = "idle",
  hop = 0,
  paused = false,
  mood,
  palette,
  background,
  style,
}: {
  id: AgentId;
  size?: number;
  motion?: AgentMotion;
  /** Cambia el número para que dé un saltito. */
  hop?: number;
  paused?: boolean;
  mood?: FaceName;
  palette?: PaletteName;
  background?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const reduce = useReducedMotion();
  const loop = useRef(new Animated.Value(0)).current;
  const jump = useRef(new Animated.Value(0)).current;
  const still = reduce || paused || motion === "still";

  useEffect(() => {
    loop.stopAnimation();
    loop.setValue(0);
    if (still) return;
    const ms = motion === "working" ? WORK_MS[id] : 2600;
    const a = Animated.loop(
      Animated.timing(loop, {
        toValue: 1,
        duration: ms,
        easing: Easing.inOut(Easing.sin),
        useNativeDriver: NATIVE_DRIVER,
      }),
    );
    a.start();
    return () => a.stop();
  }, [still, motion, id, loop]);

  useEffect(() => {
    if (hop === 0 || reduce) return;
    jump.setValue(0);
    Animated.timing(jump, {
      toValue: 1,
      duration: 460,
      easing: Easing.out(Easing.quad),
      useNativeDriver: NATIVE_DRIVER,
    }).start();
  }, [hop, reduce, jump]);

  const idle = {
    transform: [
      {
        scale: loop.interpolate({
          inputRange: [0, 0.5, 1],
          outputRange: [1, 1.035, 1],
        }),
      },
    ],
  };
  const hopStyle = {
    transform: [
      {
        translateY: jump.interpolate({
          inputRange: [0, 0.4, 0.7, 1],
          outputRange: [0, -size * 0.22, 0, 0],
        }),
      },
      {
        scale: jump.interpolate({
          inputRange: [0, 0.4, 0.7, 0.85, 1],
          outputRange: [1, 1.06, 0.96, 1.02, 1],
        }),
      },
    ],
  };
  const body = still ? null : motion === "working" ? workStyle(id, loop) : idle;

  return (
    <Animated.View style={[style, hopStyle]}>
      <Animated.View style={body}>
        <AgentAvatar
          id={id}
          size={size}
          mood={mood}
          palette={palette}
          background={background}
        />
      </Animated.View>
    </Animated.View>
  );
}
