// Piezas de interfaz comunes. Paleta de la landing: fondo oscuro, acento lima
// para la acción principal y «¡Ya cayó!», burbujas propias en el chat.
import type { ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  type PressableProps,
  StyleSheet,
  TextInput,
  type TextInputProps,
  type TextStyle,
  View,
  type ViewStyle,
} from "react-native";
import { isUnavailableMessage } from "../api/errors";
import type { PaymentStatus } from "../api/types";
import { statusInfo, type Tone } from "../lib/format";
import { plainText } from "../lib/plans";
import { colors, radius, themed } from "../theme/tokens";
import { AgentAvatar } from "./AgentAvatar";
import { Icon } from "./Icon";
import { Text } from "./Text";

export function Title({
  children,
  sub,
}: {
  children: ReactNode;
  sub?: ReactNode;
}) {
  return (
    <View style={s.titleBox}>
      <Text style={s.title} accessibilityRole="header">
        {children}
      </Text>
      {sub ? <Text style={s.sub}>{sub}</Text> : null}
    </View>
  );
}

export function Section({
  title,
  children,
  right,
}: {
  title: string;
  children: ReactNode;
  right?: ReactNode;
}) {
  return (
    <View style={s.section}>
      <View style={s.sectionHead}>
        <Text style={s.sectionTitle} accessibilityRole="header">
          {title}
        </Text>
        {right}
      </View>
      {children}
    </View>
  );
}

type ButtonKind = "primary" | "secondary" | "ghost" | "danger";

export function Button({
  label,
  onPress,
  kind = "primary",
  disabled,
  busy,
  hint,
  style,
  compact,
  a11yLabel,
}: {
  label: string;
  /** Nombre para el lector de pantalla, si debe decir más que lo visible. */
  a11yLabel?: string;
  onPress: () => void;
  kind?: ButtonKind;
  disabled?: boolean;
  busy?: boolean;
  hint?: string;
  style?: ViewStyle;
  compact?: boolean;
}) {
  const off = disabled || busy;
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityLabel={a11yLabel ?? label}
      accessibilityHint={hint}
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      style={({ pressed }) => [
        s.btn,
        compact && s.btnCompact,
        s[`btn_${kind}`],
        off && s.btnOff,
        pressed && !off && s.btnPressed,
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator
          color={kind === "primary" ? colors.accentInk : colors.ink}
        />
      ) : (
        <Text
          style={[s.btnText, s[`btnText_${kind}`], compact && s.btnTextCompact]}
        >
          {label}
        </Text>
      )}
    </Pressable>
  );
}

const TONE = themed(
  (): Record<Tone, { bg: string; fg: string; border: string }> => ({
    ok: { bg: colors.accent, fg: colors.accentInk, border: colors.accent },
    wait: { bg: "transparent", fg: colors.ink, border: colors.ink3 },
    off: { bg: "transparent", fg: colors.ink3, border: colors.line },
    bad: { bg: "transparent", fg: colors.danger, border: colors.danger },
  }),
);

export function Chip({ label, tone = "off" }: { label: string; tone?: Tone }) {
  const t = TONE[tone];
  return (
    <View style={[s.chip, { backgroundColor: t.bg, borderColor: t.border }]}>
      <Text style={[s.chipText, { color: t.fg }]}>{label}</Text>
    </View>
  );
}

/** Estado de un cobro tal como lo da la API: «¡Ya cayó!» solo si `verified`. */
export function StatusChip({
  status,
  attendanceOnly,
}: {
  status: PaymentStatus;
  /** Aprobado sin CLABE activa: «Solo asistencia», sin cobro. */
  attendanceOnly?: boolean;
}) {
  const info = statusInfo(status, attendanceOnly);
  return <Chip label={info.label} tone={info.tone} />;
}

export function Card({
  children,
  style,
  onPress,
  label,
}: {
  children: ReactNode;
  style?: ViewStyle;
  onPress?: PressableProps["onPress"];
  label?: string;
}) {
  if (!onPress) return <View style={[s.card, style]}>{children}</View>;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [s.card, style, pressed && s.cardPressed]}
    >
      {children}
    </Pressable>
  );
}

export function Field({
  label,
  error,
  help,
  ...input
}: TextInputProps & { label: string; error?: string | null; help?: string }) {
  return (
    <View style={s.field}>
      <Text style={s.fieldLabel}>{label}</Text>
      <TextInput
        placeholderTextColor={colors.ink3}
        accessibilityLabel={label}
        accessibilityHint={error ?? help}
        {...input}
        style={[s.input, error ? s.inputError : null, input.style as TextStyle]}
      />
      {error ? (
        <Text style={s.fieldError} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : help ? (
        <Text style={s.fieldHelp}>{help}</Text>
      ) : null}
    </View>
  );
}

export function Loading({ label = "Cargando…" }: { label?: string }) {
  return (
    <View
      style={s.center}
      accessibilityLabel={label}
      accessibilityRole="progressbar"
    >
      <ActivityIndicator color={colors.accentText} />
      <Text style={s.centerText}>{label}</Text>
    </View>
  );
}

export function Empty({
  title,
  text,
  mascot = true,
  children,
}: {
  title?: string;
  text?: string;
  /** La nube de En Corto acompaña los estados vacíos. */
  mascot?: boolean;
  children?: ReactNode;
}) {
  return (
    <View style={s.empty}>
      {mascot ? <AgentAvatar id="en-corto" size={56} /> : null}
      {title ? <Text style={s.emptyTitle}>{title}</Text> : null}
      {text ? <Text style={s.emptyText}>{text}</Text> : null}
      {children}
    </View>
  );
}

export function ErrorBox({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  // 503 `unavailable`: no es un error de la app ni tuyo. Se dice con calma.
  if (isUnavailableMessage(message))
    return (
      <View style={s.calmBox} accessibilityRole="alert">
        <Text style={s.calmTitle}>No disponible por ahora</Text>
        <Text style={s.errorText}>
          No pudimos abrir tus datos en este momento. No hiciste nada mal:
          espera un momento y reintenta.
        </Text>
        {onRetry ? (
          <Button
            label="Reintentar"
            kind="secondary"
            compact
            onPress={onRetry}
          />
        ) : null}
      </View>
    );
  return (
    <View style={s.errorBox} accessibilityRole="alert">
      <Text style={s.errorText}>{plainText(message)}</Text>
      {onRetry ? (
        <Button label="Reintentar" kind="secondary" compact onPress={onRetry} />
      ) : null}
    </View>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <View style={s.seg} accessibilityRole="tablist" accessibilityLabel={label}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={o.label}
            style={[s.segItem, on && s.segItemOn]}
          >
            <Text style={[s.segText, on && s.segTextOn]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Checkbox({
  checked,
  onToggle,
  label,
  disabled,
  children,
}: {
  checked: boolean;
  onToggle: () => void;
  label: string;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <Pressable
      onPress={onToggle}
      disabled={disabled}
      accessibilityRole="checkbox"
      accessibilityState={{ checked, disabled: !!disabled }}
      accessibilityLabel={label}
      style={s.check}
    >
      <View style={[s.box, checked && s.boxOn, disabled && s.boxOff]}>
        {checked ? (
          <Icon name="palomita" size={14} color={colors.accentInk} />
        ) : null}
      </View>
      <View style={s.checkBody}>{children}</View>
    </Pressable>
  );
}

export function KV({ k, v }: { k: string; v: ReactNode }) {
  return (
    <View style={s.kv}>
      <Text style={s.kvK}>{k}</Text>
      {typeof v === "string" ? <Text style={s.kvV}>{v}</Text> : v}
    </View>
  );
}

export const ui = themed(() =>
  StyleSheet.create({
    page: { flex: 1, backgroundColor: colors.bg },
    pad: { paddingHorizontal: 20, paddingBottom: 32 },
    row: { flexDirection: "row", alignItems: "center", gap: 12 },
    grow: { flex: 1 },
    ink: { color: colors.ink, fontSize: 16 },
    ink2: { color: colors.ink2, fontSize: 14 },
    ink3: { color: colors.ink3, fontSize: 13 },
    strong: { color: colors.ink, fontSize: 17, fontWeight: "600" },
    gapS: { gap: 8 },
    gapM: { gap: 12 },
  }),
);

const s = themed(() =>
  StyleSheet.create({
    titleBox: { paddingTop: 20, paddingBottom: 16, gap: 4 },
    title: {
      color: colors.ink,
      fontSize: 30,
      fontWeight: "700",
      letterSpacing: -0.5,
    },
    sub: { color: colors.ink2, fontSize: 15, lineHeight: 21 },
    section: { marginTop: 24, gap: 10 },
    sectionHead: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    sectionTitle: {
      color: colors.ink2,
      fontSize: 13,
      fontWeight: "600",
      letterSpacing: 0.6,
      textTransform: "uppercase",
    },
    btn: {
      minHeight: 50,
      borderRadius: radius.pill,
      paddingHorizontal: 22,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 1,
    },
    btnCompact: { minWidth: 44, minHeight: 44, paddingHorizontal: 14 },
    btn_primary: { backgroundColor: colors.accent, borderColor: colors.accent },
    btn_secondary: { backgroundColor: "transparent", borderColor: colors.ink3 },
    btn_ghost: { backgroundColor: "transparent", borderColor: "transparent" },
    btn_danger: { backgroundColor: "transparent", borderColor: colors.danger },
    btnOff: { opacity: 0.45 },
    btnPressed: { opacity: 0.8 },
    btnText: { fontSize: 16, fontWeight: "600" },
    btnTextCompact: { fontSize: 14 },
    btnText_primary: { color: colors.accentInk },
    btnText_secondary: { color: colors.ink },
    btnText_ghost: { color: colors.ink2 },
    btnText_danger: { color: colors.danger },
    chip: {
      borderRadius: radius.pill,
      borderWidth: 1,
      paddingHorizontal: 10,
      paddingVertical: 3,
      alignSelf: "flex-start",
    },
    chipText: { fontSize: 13, fontWeight: "600" },
    card: {
      backgroundColor: colors.surface,
      borderColor: colors.line,
      borderWidth: 1,
      borderRadius: radius.surface,
      padding: 16,
    },
    cardPressed: { borderColor: colors.ink3 },
    field: { gap: 6, marginBottom: 14 },
    fieldLabel: { color: colors.ink2, fontSize: 14, fontWeight: "600" },
    input: {
      fontFamily: "HankenGrotesk_400Regular",
      minHeight: 50,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: colors.surface,
      color: colors.ink,
      fontSize: 17,
      paddingHorizontal: 14,
    },
    inputError: { borderColor: colors.danger },
    fieldError: { color: colors.danger, fontSize: 13 },
    fieldHelp: { color: colors.ink3, fontSize: 13 },
    center: { paddingVertical: 48, alignItems: "center", gap: 10 },
    centerText: { color: colors.ink2, fontSize: 15 },
    empty: {
      paddingVertical: 28,
      paddingHorizontal: 4,
      gap: 8,
    },
    emptyTitle: { color: colors.ink, fontSize: 17, fontWeight: "600" },
    emptyText: { color: colors.ink2, fontSize: 15, lineHeight: 22 },
    errorBox: {
      borderColor: colors.danger,
      borderWidth: 1,
      borderRadius: radius.surface,
      padding: 16,
      gap: 12,
      alignItems: "flex-start",
    },
    errorText: { color: colors.ink, fontSize: 15, lineHeight: 21 },
    calmBox: {
      borderColor: colors.ink3,
      borderWidth: 1,
      borderRadius: radius.surface,
      padding: 16,
      gap: 10,
      alignItems: "flex-start",
    },
    calmTitle: { color: colors.ink, fontSize: 16, fontWeight: "700" },
    seg: {
      flexDirection: "row",
      backgroundColor: colors.surface,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: colors.line,
      padding: 3,
    },
    segItem: {
      flex: 1,
      minHeight: 44,
      borderRadius: radius.pill,
      alignItems: "center",
      justifyContent: "center",
    },
    segItemOn: { backgroundColor: colors.ink },
    segText: { color: colors.ink2, fontSize: 14, fontWeight: "600" },
    segTextOn: { color: colors.bg },
    check: {
      flexDirection: "row",
      gap: 12,
      alignItems: "flex-start",
      paddingVertical: 8,
    },
    box: {
      width: 24,
      height: 24,
      borderRadius: 6,
      borderWidth: 1.5,
      borderColor: colors.ink3,
      alignItems: "center",
      justifyContent: "center",
      marginTop: 1,
    },
    boxOn: { backgroundColor: colors.accent, borderColor: colors.accent },
    boxOff: { opacity: 0.35 },
    checkBody: { flex: 1 },
    kv: {
      flexDirection: "row",
      justifyContent: "space-between",
      paddingVertical: 8,
      gap: 12,
    },
    kvK: { color: colors.ink2, fontSize: 15 },
    kvV: {
      color: colors.ink,
      fontSize: 15,
      fontWeight: "600",
      flexShrink: 1,
      textAlign: "right",
    },
  }),
);
