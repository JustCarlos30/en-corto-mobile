// El trabajo del equipo como proceso: un renglón por paso, con quién lo hace a
// la izquierda (unidos por un riel) y en qué va a la derecha. La marca dice el
// estado; las palabras solo aparecen cuando hay algo que saber («Mandado,
// esperando al banco», «No se hizo»).
import { type ReactNode, useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { type AgentId, agentById } from "../lib/agents";
import type { StepTone } from "../lib/process";
import { colors, themed } from "../theme/tokens";
import { AgentBadge } from "./AgentBadge";
import { Icon, type IconName } from "./Icon";
import { Text } from "./Text";

const TONE_WORD: Record<StepTone, string> = {
  wait: "Por aprobar",
  live: "En curso",
  ok: "Hecho",
  bad: "No se hizo",
  off: "Sin hacer",
};

/** Punto que late mientras algo está en curso; quieto si se pidió menos movimiento. */
function Pulse() {
  const o = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    let loop: Animated.CompositeAnimation | null = null;
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (!alive || reduce) return;
      loop = Animated.loop(
        Animated.sequence([
          Animated.timing(o, {
            toValue: 0.3,
            duration: 800,
            useNativeDriver: true,
          }),
          Animated.timing(o, {
            toValue: 1,
            duration: 800,
            useNativeDriver: true,
          }),
        ]),
      );
      loop.start();
    });
    return () => {
      alive = false;
      loop?.stop();
    };
  }, [o]);
  return <Animated.View style={[s.dot, { opacity: o }]} />;
}

/** Palomita dibujada (dos trazos), nítida a cualquier tamaño. */
function Tick({ size, color }: { size: number; color: string }) {
  return (
    <View
      style={{
        width: size,
        height: size * 0.55,
        borderLeftWidth: 2,
        borderBottomWidth: 2,
        borderColor: color,
        transform: [{ rotate: "-45deg" }, { translateY: -size * 0.12 }],
      }}
    />
  );
}

/** La marca de estado de un paso. */
export function StateMark({ tone }: { tone: StepTone }) {
  return (
    <View
      style={[
        s.mark,
        tone === "ok" && s.markOk,
        tone === "live" && s.markLive,
        tone === "bad" && s.markBad,
        tone === "off" && s.markOff,
      ]}
      accessible
      accessibilityLabel={TONE_WORD[tone]}
    >
      {tone === "ok" ? <Tick size={9} color={colors.accentText} /> : null}
      {tone === "live" ? <Pulse /> : null}
      {tone === "bad" ? <Text style={s.markBadText}>!</Text> : null}
      {tone === "off" ? <View style={s.dash} /> : null}
    </View>
  );
}

/** Casilla para elegir un paso (o todos los de un grupo). */
export function PickBox({
  checked,
  partial,
  disabled,
  onToggle,
  label,
}: {
  checked: boolean;
  /** Algunos sí y otros no: se dibuja una raya. */
  partial?: boolean;
  disabled?: boolean;
  onToggle: () => void;
  label: string;
}) {
  return (
    <Pressable
      onPress={onToggle}
      disabled={disabled}
      hitSlop={10}
      accessibilityRole="checkbox"
      accessibilityState={{
        checked: partial ? "mixed" : checked,
        disabled: !!disabled,
      }}
      accessibilityLabel={label}
      style={[
        s.box,
        (checked || partial) && s.boxOn,
        disabled && s.boxDisabled,
      ]}
    >
      {partial ? (
        <View style={s.boxDash} />
      ) : checked ? (
        <Tick size={10} color={colors.accentInk} />
      ) : null}
    </Pressable>
  );
}

const NOTE_COLOR = (tone: StepTone | undefined) =>
  tone === "bad"
    ? colors.danger
    : tone === "live"
      ? colors.accentText
      : colors.ink3;

/**
 * Un paso del proceso. `agent` pone la cara y el nombre de quien lo hace; sin
 * él es un renglón hijo (dentro de un grupo abierto). `right` es la marca de
 * estado o la casilla para elegirlo.
 */
export function ProcessRow({
  agent,
  icon,
  text,
  detail,
  note,
  tone,
  right,
  last,
  children,
}: {
  agent?: AgentId;
  /** Ícono del tipo de paso para un renglón hijo (en lugar del punto). */
  icon?: IconName;
  text: ReactNode;
  /** Segundo renglón, más tenue (la fecha, el importe). */
  detail?: string | null;
  note?: string | null;
  tone?: StepTone;
  right?: ReactNode;
  /** El último renglón no continúa el riel. */
  last?: boolean;
  children?: ReactNode;
}) {
  return (
    <View style={s.row}>
      <View style={s.railCol}>
        {agent ? (
          <AgentBadge id={agent} />
        ) : icon ? (
          <Icon name={icon} size={16} color={colors.ink3} style={s.kind} />
        ) : (
          <View style={s.node} />
        )}
        {last ? null : <View style={s.rail} />}
      </View>
      <View style={[s.body, !last && s.bodyGap]}>
        {typeof text === "string" ? <Text style={s.text}>{text}</Text> : text}
        {detail ? <Text style={s.detail}>{detail}</Text> : null}
        {/* Primero qué se hace; abajo, quién y en qué va, en un renglón. */}
        {agent || note ? (
          <Text style={s.meta}>
            {agent ? agentById(agent).name : null}
            {agent && note ? " · " : null}
            {note ? (
              <Text style={{ color: NOTE_COLOR(tone) }}>{note}</Text>
            ) : null}
          </Text>
        ) : null}
        {children}
      </View>
      {right ?? (tone ? <StateMark tone={tone} /> : null)}
    </View>
  );
}

/**
 * Varios pasos iguales en un solo renglón («12 cobros CoDi»). Tocar el renglón
 * los despliega uno por uno.
 */
export function ProcessFold({
  agent,
  title,
  note,
  tone,
  right,
  last,
  children,
}: {
  agent: AgentId;
  title: string;
  note?: string | null;
  tone?: StepTone;
  right?: ReactNode;
  last?: boolean;
  /** Los pasos del grupo, como `ProcessRow` sin `agent`. */
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <ProcessRow
      agent={agent}
      last={last}
      tone={tone}
      right={right}
      note={note}
      text={
        <Pressable
          onPress={() => setOpen((v) => !v)}
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityLabel={`${title}. ${open ? "Ocultar" : "Ver"} cada uno`}
          style={s.fold}
        >
          <Text style={s.text}>{title}</Text>
          <Icon
            name="chevron"
            size={16}
            color={colors.ink3}
            style={open ? s.chevOpen : undefined}
          />
        </Pressable>
      }
    >
      {open ? <View style={s.children}>{children}</View> : null}
    </ProcessRow>
  );
}

/** El equipo está trabajando en algo (por ejemplo, armando la respuesta). */
export function Working({ agent, text }: { agent: AgentId; text: string }) {
  return (
    <View
      style={s.working}
      accessible
      accessibilityLiveRegion="polite"
      accessibilityLabel={`${agentById(agent).name}: ${text}`}
    >
      <AgentBadge id={agent} />
      <Text style={s.workingText}>{text}</Text>
      <StateMark tone="live" />
    </View>
  );
}

const s = themed(() =>
  StyleSheet.create({
    row: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
    railCol: { width: 28, alignItems: "center", alignSelf: "stretch" },
    rail: {
      flex: 1,
      width: 1,
      backgroundColor: colors.line,
      marginTop: 4,
      minHeight: 8,
    },
    node: {
      width: 7,
      height: 7,
      borderRadius: 4,
      backgroundColor: colors.line,
      marginTop: 7,
    },
    body: { flex: 1, minWidth: 0 },
    bodyGap: { paddingBottom: 14 },
    meta: { color: colors.ink3, fontSize: 13, lineHeight: 18, marginTop: 2 },
    text: { color: colors.ink, fontSize: 15, lineHeight: 21, flexShrink: 1 },
    detail: { color: colors.ink3, fontSize: 13, lineHeight: 18, marginTop: 1 },
    kind: { marginTop: 3 },
    note: { fontSize: 13, lineHeight: 18, marginTop: 2 },
    fold: { flexDirection: "row", alignItems: "center", gap: 6 },
    chevOpen: { transform: [{ rotate: "90deg" }] },
    children: { marginTop: 10 },
    mark: {
      width: 22,
      height: 22,
      borderRadius: 11,
      borderWidth: 1.5,
      borderColor: colors.ink3,
      alignItems: "center",
      justifyContent: "center",
      marginTop: 2,
    },
    // Hecho: aro y palomita en lima, sin relleno (el relleno es de las casillas).
    markOk: { borderColor: colors.accentText },
    markLive: { borderColor: colors.accentText },
    markBad: { borderColor: colors.danger },
    markBadText: { color: colors.danger, fontWeight: "800", fontSize: 13 },
    markOff: { borderColor: colors.line },
    dash: { width: 8, height: 1.5, backgroundColor: colors.ink3 },
    dot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: colors.accentText,
    },
    box: {
      width: 22,
      height: 22,
      borderRadius: 7,
      borderWidth: 1.5,
      borderColor: colors.ink3,
      alignItems: "center",
      justifyContent: "center",
      marginTop: 1,
    },
    boxOn: { backgroundColor: colors.accent, borderColor: colors.accent },
    boxDisabled: { opacity: 0.35 },
    boxDash: { width: 10, height: 2, backgroundColor: colors.accentInk },
    working: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingVertical: 8,
    },
    workingText: { color: colors.ink2, fontSize: 14, flex: 1 },
  }),
);
