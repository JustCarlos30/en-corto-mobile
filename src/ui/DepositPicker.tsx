// El anticipo en tres opciones: «No, que paguen todo», «Un porcentaje» (20,
// 30, 50 % u otro) y «Una cantidad fija». Abajo, lo que verá su cliente en
// WhatsApp con el precio que ya escribió. Lo usan el alta (grande, un paso)
// y el perfil (compacto). La lógica vive en lib/deposit.ts.
import { useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import {
  DEPOSIT_COPY,
  type DepositChoice,
  type DepositMode,
  depositExample,
  depositFor,
  depositValues,
  PERCENT_CHIPS,
  pickMode,
} from "../lib/deposit";
import { formatMoney } from "../lib/format";
import { colors, radius, themed } from "../theme/tokens";
import { Text } from "./Text";

const MODES: readonly DepositMode[] = ["none", "percent", "fixed"];

function isChip(percent: string): boolean {
  return PERCENT_CHIPS.some((c) => String(c) === percent);
}

export function DepositPicker({
  value,
  onChange,
  priceMinor,
  client,
  visit,
  error,
  onSubmit,
  big = false,
}: {
  value: DepositChoice;
  onChange: (next: DepositChoice) => void;
  /** El precio ya válido, para el ejemplo y el tope del fijo. */
  priceMinor: number | null;
  /** «cliente» / «paciente» / «alumno». */
  client: string;
  /** «cita» / «consulta». */
  visit: string;
  error?: string | null;
  /** Enter en los cuadros (el alta avanza). */
  onSubmit?: () => void;
  /** Tamaño del alta (un paso por pantalla). */
  big?: boolean;
}) {
  // «Otro» abierto: el porcentaje se escribe a mano.
  // Se deriva también del valor: el perfil llega después de montar.
  const [otherOpen, setCustom] = useState(false);
  const custom =
    otherOpen ||
    (value.mode === "percent" &&
      value.percent !== "" &&
      !isChip(value.percent));
  const detail: Record<DepositMode, string> = {
    none: `Se cobra el total de cada ${visit}.`,
    percent: `Una parte de cada ${visit}.`,
    fixed: `La misma cantidad en cada ${visit}.`,
  };

  function pick(mode: DepositMode) {
    if (mode !== "percent") setCustom(false);
    onChange(pickMode(value, mode));
  }

  const errorLine = error ? (
    <Text
      style={s.error}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
    >
      {error}
    </Text>
  ) : null;
  // Con porcentaje o fijo, el error va junto a su cuadro.
  const inline = value.mode === "percent" || value.mode === "fixed";

  return (
    <View style={s.wrap} accessibilityRole="radiogroup">
      {MODES.map((mode) => {
        const on = value.mode === mode;
        return (
          <View key={mode} style={[s.option, big && s.optionBig, on && s.on]}>
            <Pressable
              onPress={() => pick(mode)}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              accessibilityLabel={`${DEPOSIT_COPY[mode]}. ${detail[mode]}`}
              style={({ pressed }) => [s.head, pressed && s.pressed]}
            >
              <View style={[s.radio, on && s.radioOn]}>
                {on ? <View style={s.radioDot} /> : null}
              </View>
              <View style={s.grow}>
                <Text style={[s.label, big && s.labelBig]}>
                  {DEPOSIT_COPY[mode]}
                </Text>
                <Text style={s.detail}>{detail[mode]}</Text>
              </View>
            </Pressable>

            {on && mode === "percent" ? (
              <View style={s.more}>
                <View style={s.chips} accessibilityRole="radiogroup">
                  {PERCENT_CHIPS.map((c) => {
                    const sel = !custom && value.percent === String(c);
                    return (
                      <Chip
                        key={c}
                        label={`${c} %`}
                        selected={sel}
                        onPress={() => {
                          setCustom(false);
                          onChange({ ...value, percent: String(c) });
                        }}
                      />
                    );
                  })}
                  <Chip
                    label={DEPOSIT_COPY.other}
                    selected={custom}
                    onPress={() => {
                      setCustom(true);
                      onChange({
                        ...value,
                        percent: isChip(value.percent) ? "" : value.percent,
                      });
                    }}
                  />
                </View>
                {custom ? (
                  <Box
                    value={value.percent}
                    onChangeText={(t) =>
                      onChange({
                        ...value,
                        percent: t.replace(/\D/g, "").slice(0, 2),
                      })
                    }
                    placeholder="De 1 a 90"
                    suffix="%"
                    label="Porcentaje del anticipo"
                    maxLength={2}
                    error={!!error}
                    onSubmit={onSubmit}
                    big={big}
                  />
                ) : null}
                {errorLine}
              </View>
            ) : null}

            {on && mode === "fixed" ? (
              <View style={s.more}>
                <Box
                  value={value.fixed}
                  onChangeText={(t) =>
                    onChange({ ...value, fixed: t.replace(/[^\d.,]/g, "") })
                  }
                  placeholder={
                    priceMinor !== null
                      ? `Menos de ${formatMoney(priceMinor)}`
                      : "Pesos"
                  }
                  prefix="$"
                  suffix="MXN"
                  label="Anticipo en pesos"
                  maxLength={9}
                  error={!!error}
                  onSubmit={onSubmit}
                  big={big}
                />
                {errorLine}
              </View>
            ) : null}
          </View>
        );
      })}

      {inline ? null : errorLine}

      <Preview value={value} priceMinor={priceMinor} client={client} />
    </View>
  );
}

/** Lo que verá su cliente: los botones de pago del mensaje de WhatsApp. */
function Preview({
  value,
  priceMinor,
  client,
}: {
  value: DepositChoice;
  priceMinor: number | null;
  client: string;
}) {
  // Sin texto: falta el precio o el anticipo todavía no es válido.
  const text = depositExample(value, priceMinor, client);
  if (!text || priceMinor === null) return null;
  const d = depositFor(priceMinor, depositValues(value));
  return (
    <View
      style={s.preview}
      accessible
      accessibilityLabel={text}
      accessibilityLiveRegion="polite"
    >
      <Text style={s.previewLabel}>
        {d > 0 ? `Tu ${client} verá:` : `Tu ${client} verá solo el total:`}
      </Text>
      <View style={s.pills}>
        {d > 0 ? (
          <View style={[s.pill, s.pillMain]}>
            <Text style={[s.pillText, s.pillMainText]}>
              Anticipo {formatMoney(d)}
            </Text>
          </View>
        ) : null}
        <View style={[s.pill, d > 0 ? null : s.pillMain]}>
          <Text style={[s.pillText, d > 0 ? null : s.pillMainText]}>
            Total {formatMoney(priceMinor)}
          </Text>
        </View>
      </View>
    </View>
  );
}

function Chip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={label}
      style={({ pressed }) => [
        s.chip,
        selected && s.chipOn,
        pressed && s.pressed,
      ]}
    >
      <Text style={[s.chipText, selected && s.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

function Box({
  value,
  onChangeText,
  placeholder,
  prefix,
  suffix,
  label,
  maxLength,
  error,
  onSubmit,
  big,
}: {
  value: string;
  onChangeText: (t: string) => void;
  placeholder: string;
  prefix?: string;
  suffix?: string;
  label: string;
  maxLength: number;
  error: boolean;
  onSubmit?: () => void;
  big: boolean;
}) {
  const [focused, setFocused] = useState(false);
  return (
    <View
      style={[
        s.box,
        big && s.boxBig,
        focused && s.boxFocus,
        error && s.boxError,
      ]}
    >
      {prefix ? (
        <Text style={s.affix} accessibilityElementsHidden>
          {prefix}
        </Text>
      ) : null}
      <TextInput
        value={value}
        onChangeText={onChangeText}
        onSubmitEditing={onSubmit}
        placeholder={placeholder}
        placeholderTextColor={colors.ink3}
        accessibilityLabel={label}
        keyboardType="decimal-pad"
        inputMode="decimal"
        maxLength={maxLength}
        autoFocus={big}
        submitBehavior="submit"
        returnKeyType="next"
        {...({ dataSet: { focus: "box" } } as object)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={[s.input, big && s.inputBig]}
      />
      {suffix ? (
        <Text style={s.affix} accessibilityElementsHidden>
          {suffix}
        </Text>
      ) : null}
    </View>
  );
}

const s = themed(() =>
  StyleSheet.create({
    wrap: { gap: 12 },
    grow: { flex: 1, minWidth: 0 },
    option: {
      borderRadius: 14,
      borderWidth: 2,
      borderColor: colors.line,
      backgroundColor: colors.surface,
    },
    optionBig: {},
    on: { borderColor: colors.accentText },
    head: {
      flexDirection: "row",
      alignItems: "center",
      gap: 14,
      minHeight: 64,
      paddingHorizontal: 18,
      paddingVertical: 14,
    },
    pressed: { opacity: 0.7 },
    radio: {
      width: 22,
      height: 22,
      borderRadius: 11,
      borderWidth: 2,
      borderColor: colors.ink3,
      alignItems: "center",
      justifyContent: "center",
    },
    radioOn: { borderColor: colors.accentText },
    radioDot: {
      width: 10,
      height: 10,
      borderRadius: 5,
      backgroundColor: colors.accentText,
    },
    label: { color: colors.ink, fontSize: 16, fontWeight: "600" },
    labelBig: { fontSize: 18 },
    detail: { color: colors.ink3, fontSize: 14, lineHeight: 19 },
    more: { gap: 12, paddingHorizontal: 16, paddingBottom: 16 },
    chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    chip: {
      minHeight: 44,
      minWidth: 64,
      paddingHorizontal: 16,
      borderRadius: radius.pill,
      borderWidth: 1.5,
      borderColor: colors.line,
      backgroundColor: colors.surface2,
      alignItems: "center",
      justifyContent: "center",
    },
    chipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
    chipText: {
      color: colors.ink,
      fontSize: 16,
      fontWeight: "600",
      fontVariant: ["tabular-nums"],
    },
    chipTextOn: { color: colors.accentInk },
    box: {
      flexDirection: "row",
      alignItems: "center",
      minHeight: 52,
      borderRadius: 12,
      borderWidth: 2,
      borderColor: colors.line,
      backgroundColor: colors.bg,
      paddingHorizontal: 14,
      gap: 8,
    },
    boxBig: { minHeight: 60 },
    boxFocus: { borderColor: colors.accentText },
    boxError: { borderColor: colors.danger },
    input: {
      flex: 1,
      minWidth: 0,
      fontFamily: "HankenGrotesk_500Medium",
      fontSize: 18,
      color: colors.ink,
      paddingVertical: 10,
      fontVariant: ["tabular-nums"],
    },
    inputBig: { fontSize: 22 },
    affix: { color: colors.ink2, fontSize: 18, fontWeight: "600" },
    error: { color: colors.danger, fontSize: 15, lineHeight: 21 },
    preview: {
      gap: 10,
      padding: 14,
      borderRadius: radius.surface,
      backgroundColor: colors.accentSoft,
    },
    previewLabel: { color: colors.ink2, fontSize: 14, fontWeight: "600" },
    pills: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    pill: {
      paddingHorizontal: 14,
      paddingVertical: 9,
      borderRadius: radius.pill,
      borderWidth: 1.5,
      borderColor: colors.accentText,
      backgroundColor: colors.surface,
    },
    pillMain: {
      backgroundColor: colors.accent,
      borderColor: colors.accent,
    },
    pillText: {
      color: colors.ink,
      fontSize: 16,
      fontWeight: "700",
      fontVariant: ["tabular-nums"],
    },
    pillMainText: { color: colors.accentInk },
  }),
);
