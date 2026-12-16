import { router } from "expo-router";
import { StyleSheet, View } from "react-native";
import { API_MOCK } from "../api/config";
import type { Charge } from "../api/types";
import {
  formatDay,
  formatMoney,
  formatTime,
  maskedPhone,
  statusInfo,
} from "../lib/format";
import { colors, themed } from "../theme/tokens";
import { Card, StatusChip } from "./kit";
import { Text } from "./Text";

export function ChargeRow({
  charge,
  showDay,
}: {
  charge: Charge;
  showDay?: boolean;
}) {
  const when = showDay
    ? `${formatDay(charge.appointmentAt)} · ${formatTime(charge.appointmentAt)}`
    : formatTime(charge.appointmentAt);
  const label = `${charge.patient.alias}, ${when}, ${formatMoney(charge.amountMinor)}, ${statusInfo(charge.status, charge.attendanceOnly).label}`;
  return (
    <Card
      onPress={() => router.push(`/cobro/${charge.id}`)}
      label={label}
      style={s.card}
    >
      <View style={s.row}>
        <Text style={s.time}>{when}</Text>
        <View style={s.body}>
          <Text style={s.name} numberOfLines={1}>
            {charge.patient.alias}
          </Text>
          <Text style={s.meta} numberOfLines={1}>
            {charge.concept} · {maskedPhone(charge.patient.phoneLast4)}
          </Text>
        </View>
        <View style={s.right}>
          <Text style={s.amount}>{formatMoney(charge.amountMinor)}</Text>
          <StatusChip
            status={charge.status}
            attendanceOnly={charge.attendanceOnly}
          />
        </View>
      </View>
    </Card>
  );
}

export function DemoBanner() {
  if (!API_MOCK) return null;
  return (
    <View style={s.demo} accessibilityRole="text">
      <Text style={s.demoText}>Modo demo · datos de ejemplo, sin backend</Text>
    </View>
  );
}

const s = themed(() =>
  StyleSheet.create({
    card: { paddingVertical: 14 },
    row: { flexDirection: "row", alignItems: "center", gap: 12 },
    time: {
      color: colors.ink2,
      fontSize: 14,
      fontVariant: ["tabular-nums"],
      minWidth: 44,
    },
    body: { flex: 1, gap: 2 },
    name: { color: colors.ink, fontSize: 16, fontWeight: "600" },
    meta: { color: colors.ink3, fontSize: 13 },
    right: { alignItems: "flex-end", gap: 6 },
    amount: {
      color: colors.ink,
      fontSize: 16,
      fontWeight: "600",
      fontVariant: ["tabular-nums"],
    },
    demo: {
      backgroundColor: colors.surface,
      borderBottomColor: colors.line,
      borderBottomWidth: 1,
      paddingVertical: 6,
      alignItems: "center",
    },
    demoText: { color: colors.ink2, fontSize: 12, fontWeight: "600" },
  }),
);
