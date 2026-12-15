// «Primeros pasos» arriba del chat: una tarjeta corta que se pliega, se cierra
// (vuelve desde el menú) y se tacha sola con datos del servidor
// (lib/first-steps.ts). Tocar un paso lo hace: abre la pantalla o deja el
// mensaje escrito en el chat. La palomita que se acaba de ganar da un saltito
// una vez; con «reducir movimiento» solo aparece.
import { useEffect, useRef, useState } from "react";
import { Animated, Easing, Pressable, StyleSheet, View } from "react-native";
import {
  type Checklist,
  type FirstStep,
  type FirstStepId,
  newlyDone,
  type StepState,
} from "../lib/first-steps";
import { colors, radius, themed } from "../theme/tokens";
import { Icon } from "./Icon";
import { LiveAgent } from "./LiveAgent";
import { NATIVE_DRIVER, useReducedMotion } from "./motion";
import { Text } from "./Text";

const STATE_LABEL: Record<StepState, string> = {
  done: "Hecho",
  todo: "Pendiente",
  waiting: "En revisión",
  unknown: "Cargando",
};

function Mark({
  state,
  next,
  play,
}: {
  state: StepState;
  next: boolean;
  play: boolean;
}) {
  const reduce = useReducedMotion();
  const v = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!play || reduce) return;
    v.setValue(0);
    Animated.timing(v, {
      toValue: 1,
      duration: 480,
      easing: Easing.out(Easing.back(3)),
      useNativeDriver: NATIVE_DRIVER,
    }).start();
  }, [play, reduce, v]);
  if (state === "done")
    return (
      <Animated.View
        style={[
          s.mark,
          s.markDone,
          {
            transform: [
              {
                scale: v.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0.4, 1],
                }),
              },
            ],
          },
        ]}
      >
        <Icon name="palomita" size={14} color={colors.accentInk} />
      </Animated.View>
    );
  return (
    <View
      style={[
        s.mark,
        next && s.markNext,
        state === "waiting" && s.markWait,
        state === "unknown" && s.markUnknown,
      ]}
    />
  );
}

function Row({
  step,
  next,
  play,
  onPress,
}: {
  step: FirstStep;
  next: boolean;
  play: boolean;
  onPress: (s: FirstStep) => void;
}) {
  const done = step.state === "done";
  // Lo hecho ya no se toca (salvo la cuenta, que abre su estado).
  const tappable = !done || step.id === "cuenta";
  const showDetail = !!step.detail && (step.id === "cuenta" || next);
  const status = next ? "Lo que sigue" : STATE_LABEL[step.state];
  return (
    <Pressable
      onPress={tappable ? () => onPress(step) : undefined}
      disabled={!tappable}
      accessibilityRole="button"
      accessibilityLabel={`${step.title}${step.optional ? ", opcional" : ""}. ${status}.${showDetail ? ` ${step.detail}` : ""}`}
      accessibilityHint={tappable && !done ? step.actionLabel : undefined}
      accessibilityState={{ checked: done, disabled: !tappable }}
      style={({ pressed }) => [
        s.row,
        next && s.rowNext,
        pressed && tappable && s.rowPressed,
      ]}
    >
      <Mark state={step.state} next={next} play={play} />
      <View style={s.rowText}>
        <Text
          style={[s.title, done && s.titleDone, next && s.titleNext]}
          numberOfLines={2}
        >
          {step.title}
          {step.optional && !done ? (
            <Text style={s.optional}> · Opcional</Text>
          ) : null}
        </Text>
        {showDetail ? <Text style={s.detail}>{step.detail}</Text> : null}
      </View>
      {next ? <Icon name="chevron" size={16} color={colors.ink2} /> : null}
    </Pressable>
  );
}

export function FirstStepsCard({
  list,
  mode,
  onStep,
  onToggle,
  onClose,
}: {
  list: Checklist;
  mode: "open" | "collapsed" | "celebrate";
  onStep: (s: FirstStep) => void;
  onToggle: () => void;
  onClose: () => void;
}) {
  // Qué estaba hecho antes: lo que se acaba de hacer da su saltito una vez.
  const before = useRef<Map<FirstStepId, StepState> | null>(null);
  const [fresh, setFresh] = useState<ReadonlySet<FirstStepId>>(new Set());
  const signature = list.steps.map((x) => `${x.id}:${x.state}`).join(",");
  // biome-ignore lint/correctness/useExhaustiveDependencies: solo cuando cambia algún estado.
  useEffect(() => {
    const ids = newlyDone(before.current, list.steps);
    if (list.anyKnown)
      before.current = new Map(list.steps.map((x) => [x.id, x.state]));
    if (ids.length) setFresh(new Set(ids));
  }, [signature]);

  if (mode === "celebrate")
    return (
      <View
        style={[s.card, s.celebrate]}
        accessible
        accessibilityLiveRegion="polite"
        accessibilityLabel="Listo, ya está todo. Tu equipo ya puede agendar, cobrar y recordar por ti."
      >
        <LiveAgent id="en-corto" size={40} motion="still" hop={1} />
        <View style={s.rowText}>
          <Text style={s.head}>Listo, ya está todo.</Text>
          <Text style={s.detail}>
            Tu equipo ya puede agendar, cobrar y recordar por ti.
          </Text>
        </View>
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Cerrar"
          style={({ pressed }) => [s.iconBtn, pressed && s.rowPressed]}
        >
          <Icon name="cerrar" size={18} color={colors.ink2} />
        </Pressable>
      </View>
    );

  const open = mode === "open";
  const progress = `${list.done} de ${list.total}`;
  return (
    <View style={s.card}>
      <View style={s.header}>
        <Pressable
          onPress={onToggle}
          accessibilityRole="button"
          accessibilityLabel={`Primeros pasos, ${progress}${!open && list.next ? `. Sigue: ${list.next.title}` : ""}`}
          accessibilityHint={open ? "Pliega la lista" : "Muestra la lista"}
          accessibilityState={{ expanded: open }}
          style={s.headMain}
        >
          <View style={s.headLine}>
            <Text style={s.head}>Primeros pasos</Text>
            <Text style={s.count}>{progress}</Text>
          </View>
          <View style={s.bar}>
            <View
              style={[
                s.barFill,
                { width: `${(list.done / Math.max(1, list.total)) * 100}%` },
              ]}
            />
          </View>
          {!open && list.next ? (
            <Text style={s.detail} numberOfLines={1}>
              Sigue: {list.next.title}
            </Text>
          ) : null}
        </Pressable>
        <Pressable
          onPress={onToggle}
          accessibilityRole="button"
          accessibilityLabel={
            open ? "Plegar primeros pasos" : "Ver primeros pasos"
          }
          style={({ pressed }) => [s.iconBtn, pressed && s.rowPressed]}
        >
          <Icon
            name="chevron"
            size={16}
            color={colors.ink2}
            style={{ transform: [{ rotate: open ? "-90deg" : "90deg" }] }}
          />
        </Pressable>
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Cerrar primeros pasos"
          accessibilityHint="Vuelven desde el menú"
          style={({ pressed }) => [s.iconBtn, pressed && s.rowPressed]}
        >
          <Icon name="cerrar" size={18} color={colors.ink2} />
        </Pressable>
      </View>
      {open ? (
        <View style={s.list}>
          {list.steps.map((step) => (
            <Row
              key={step.id}
              step={step}
              next={list.next?.id === step.id}
              play={fresh.has(step.id)}
              onPress={onStep}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const s = themed(() =>
  StyleSheet.create({
    card: {
      marginHorizontal: 12,
      marginTop: 4,
      marginBottom: 4,
      paddingLeft: 14,
      paddingRight: 4,
      paddingVertical: 6,
      borderRadius: radius.bubble,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.line,
    },
    celebrate: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingVertical: 10,
    },
    header: { flexDirection: "row", alignItems: "center" },
    headMain: { flex: 1, minHeight: 44, justifyContent: "center", gap: 6 },
    headLine: { flexDirection: "row", alignItems: "baseline", gap: 8 },
    head: { color: colors.ink, fontSize: 15, fontWeight: "700" },
    count: { color: colors.ink3, fontSize: 13 },
    bar: {
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.surface2,
      overflow: "hidden",
      marginRight: 8,
    },
    barFill: { height: 4, borderRadius: 2, backgroundColor: colors.accent },
    iconBtn: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: "center",
      justifyContent: "center",
    },
    list: { paddingRight: 10, paddingBottom: 4, gap: 2 },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      minHeight: 44,
      paddingVertical: 6,
      paddingHorizontal: 8,
      marginLeft: -8,
      borderRadius: 10,
    },
    rowNext: { backgroundColor: colors.accentSoft },
    rowPressed: { backgroundColor: colors.surface2 },
    rowText: { flex: 1, gap: 2 },
    mark: {
      width: 22,
      height: 22,
      borderRadius: 11,
      borderWidth: 1.5,
      borderColor: colors.ink3,
      alignItems: "center",
      justifyContent: "center",
    },
    markDone: { backgroundColor: colors.accent, borderColor: colors.accent },
    markNext: { borderColor: colors.ink, borderWidth: 2 },
    markWait: { borderStyle: "dashed" },
    markUnknown: { borderColor: colors.line },
    title: { color: colors.ink, fontSize: 15, lineHeight: 20 },
    titleDone: { color: colors.ink3 },
    titleNext: { fontWeight: "700" },
    optional: { color: colors.ink3, fontSize: 13 },
    detail: { color: colors.ink3, fontSize: 13, lineHeight: 18 },
  }),
);
