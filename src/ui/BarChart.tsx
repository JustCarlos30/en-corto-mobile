// Barras simples del confirmado por día. Sin librería: siete vistas con su
// cifra arriba y el día abajo. El color de las barras es el acento «de texto»
// (lima en oscuro, oliva en claro) para que se distingan del fondo en los dos.
import { StyleSheet, View } from "react-native";
import type { DayBar } from "../lib/finance";
import { formatMoney } from "../lib/format";
import { colors, themed } from "../theme/tokens";
import { Text } from "./Text";

const H = 132;
/** Lugar para la cifra arriba de la barra más alta. */
const LABEL = 20;

/** $1,650 → «$1.6k» cuando no cabe; montos chicos tal cual. */
function short(minor: number): string {
  const pesos = minor / 100;
  if (pesos < 1000) return formatMoney(minor);
  return `$${(pesos / 1000).toFixed(pesos < 10_000 ? 1 : 0)}k`;
}

export function BarChart({ bars, today }: { bars: DayBar[]; today: string }) {
  const max = Math.max(...bars.map((b) => b.minor), 1);
  const label = bars
    .map(
      (b) =>
        `${b.day === today ? "hoy" : b.day}: ${b.minor ? formatMoney(b.minor) : "nada"}`,
    )
    .join(", ");
  return (
    <View
      style={s.wrap}
      accessible
      accessibilityLabel={`Confirmado por día, últimos 7 días. ${label}`}
    >
      {bars.map((b) => {
        const h = b.minor
          ? Math.max(4, Math.round((b.minor / max) * (H - LABEL)))
          : 2;
        const isToday = b.day === today;
        return (
          <View key={b.day} style={s.col}>
            <View style={s.track}>
              {b.minor ? (
                <Text style={s.value} numberOfLines={1}>
                  {short(b.minor)}
                </Text>
              ) : null}
              <View
                style={[s.bar, { height: h }, b.minor ? null : s.barEmpty]}
              />
            </View>
            <Text style={[s.day, isToday && s.dayToday]}>
              {isToday ? "Hoy" : b.label}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const s = themed(() =>
  StyleSheet.create({
    wrap: { flexDirection: "row", gap: 6, alignItems: "flex-end" },
    col: { flex: 1, alignItems: "center", gap: 6 },
    value: {
      marginBottom: 4,
      color: colors.ink2,
      fontSize: 11,
      fontWeight: "600",
      fontVariant: ["tabular-nums"],
    },
    track: {
      height: H,
      width: "100%",
      justifyContent: "flex-end",
      borderBottomWidth: 1,
      borderBottomColor: colors.line,
    },
    bar: {
      width: "70%",
      alignSelf: "center",
      backgroundColor: colors.accentText,
      borderTopLeftRadius: 6,
      borderTopRightRadius: 6,
    },
    barEmpty: { backgroundColor: colors.line },
    day: { color: colors.ink3, fontSize: 12, fontWeight: "600" },
    dayToday: { color: colors.ink },
  }),
);
