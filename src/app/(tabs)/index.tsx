import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { FlatList, RefreshControl, StyleSheet, Text, View } from "react-native";
import { api } from "../../api/client";
import { call } from "../../api/errors";
import type { Charge } from "../../api/types";
import { useApi } from "../../hooks/useApi";
import { formatMoney, mxDay } from "../../lib/format";
import { useAppEvents, useEventsStatus } from "../../state/events";
import { colors, radius } from "../../theme/tokens";
import { Card, Empty, ErrorBox, Loading, ui } from "../../ui/kit";
import { ChargeRow } from "../../ui/rows";

const PLAN_AND_CHARGE_EVENTS = [
  "charge.updated",
  "payment.verified",
  "plan.created",
  "plan.updated",
] as const;

const LONG_DAYS = [
  "domingo",
  "lunes",
  "martes",
  "miércoles",
  "jueves",
  "viernes",
  "sábado",
];

function summary(items: Charge[]) {
  const counted = items.filter((c) => c.status !== "cancelled");
  // Solo `verified` cuenta como confirmado: lo dice el banco, no la app.
  const paid = counted.filter((c) => c.status === "verified");
  return {
    paid: paid.length,
    total: counted.length,
    confirmedMinor: paid.reduce((sum, c) => sum + c.amountMinor, 0),
  };
}

export default function Hoy() {
  const day = mxDay();
  const agenda = useApi(
    () => call(api.GET("/agenda", { params: { query: { day } } })),
    [day],
  );
  const plans = useApi(
    () =>
      call(
        api.GET("/plans", {
          params: { query: { status: "pending", limit: 5 } },
        }),
      ),
    [],
  );
  const live = useEventsStatus();

  // Aprobar o rechazar un plan no genera evento: al volver a Hoy se revisa.
  const reloadPlans = plans.reload;
  useFocusEffect(
    useCallback(() => {
      void reloadPlans({ silent: true });
    }, [reloadPlans]),
  );
  const [toast, setToast] = useState<string | null>(null);

  useAppEvents(PLAN_AND_CHARGE_EVENTS, (e) => {
    if (e.type === "payment.verified" && "alias" in e.data) {
      setToast(
        `¡Ya cayó! ${e.data.alias} pagó ${formatMoney(e.data.amountMinor)}.`,
      );
    }
    const plan = e.type === "plan.created" || e.type === "plan.updated";
    if (!plan) void agenda.reload({ silent: true });
    if (plan || e.type === "reset") void plans.reload({ silent: true });
  });

  const items = agenda.data?.items ?? [];
  const sum = summary(items);
  const pendingPlans = plans.data?.items.length ?? 0;
  const weekday = LONG_DAYS[new Date(`${day}T12:00:00-06:00`).getUTCDay()];

  const header = (
    <View>
      <View style={s.head}>
        <Text style={s.title} accessibilityRole="header">
          Hoy
        </Text>
        <Text
          style={s.live}
          accessibilityLabel={
            live === "open" ? "En vivo" : "Sin conexión en vivo"
          }
        >
          {live === "open" ? "● En vivo" : "○ Reconectando"}
        </Text>
      </View>
      <Text style={s.date}>{weekday}</Text>

      {agenda.data ? (
        <View
          style={s.summary}
          accessible
          accessibilityLabel={`Van ${sum.paid} de ${sum.total}. ${formatMoney(sum.confirmedMinor)} confirmado por el banco.`}
        >
          <Text style={s.summaryBig}>
            Van {sum.paid} de {sum.total}
          </Text>
          <Text style={s.summaryMoney}>
            {formatMoney(sum.confirmedMinor)} confirmado
          </Text>
          <Text style={s.summaryNote}>
            Solo cuenta lo que el banco ya confirmó.
          </Text>
        </View>
      ) : null}

      {toast ? (
        <Card
          style={s.toast}
          onPress={() => setToast(null)}
          label={`${toast} Toca para cerrar.`}
        >
          <Text style={s.toastText} accessibilityLiveRegion="assertive">
            {toast}
          </Text>
        </Card>
      ) : null}

      {pendingPlans > 0 ? (
        <Card
          style={s.plan}
          onPress={() => router.push("/planes")}
          label={`Tienes ${pendingPlans} plan por aprobar. Abrir planes.`}
        >
          <Text style={ui.strong}>Tienes un plan por aprobar</Text>
          <Text style={ui.ink2}>
            Nada se manda hasta que lo apruebes. Toca para revisarlo.
          </Text>
        </Card>
      ) : null}

      {agenda.error && agenda.data ? <ErrorBox message={agenda.error} /> : null}
      <Text style={s.listTitle}>Citas y cobros</Text>
    </View>
  );

  return (
    <View style={ui.page}>
      <FlatList
        data={items}
        keyExtractor={(c) => c.id}
        renderItem={({ item }) => <ChargeRow charge={item} />}
        ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
        ListHeaderComponent={header}
        ListEmptyComponent={
          agenda.loading ? (
            <Loading />
          ) : agenda.error ? (
            <ErrorBox message={agenda.error} onRetry={() => agenda.reload()} />
          ) : (
            <Empty
              title="Todavía no hay citas hoy."
              text="Cuando el banco confirme un pago lo verás aquí con su «¡Ya cayó!»."
            />
          )
        }
        contentContainerStyle={ui.pad}
        refreshControl={
          <RefreshControl
            refreshing={agenda.refreshing}
            onRefresh={() => {
              void agenda.reload();
              void plans.reload({ silent: true });
            }}
            tintColor={colors.accent}
          />
        }
      />
    </View>
  );
}

const s = StyleSheet.create({
  head: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    paddingTop: 20,
  },
  title: {
    color: colors.ink,
    fontSize: 34,
    fontWeight: "700",
    letterSpacing: -0.5,
  },
  live: { color: colors.ink3, fontSize: 13, fontWeight: "600" },
  date: { color: colors.ink2, fontSize: 16, marginTop: 2, marginBottom: 16 },
  summary: {
    backgroundColor: colors.surface,
    borderRadius: radius.surface,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 20,
    gap: 4,
  },
  summaryBig: {
    color: colors.ink,
    fontSize: 28,
    fontWeight: "700",
    letterSpacing: -0.4,
  },
  summaryMoney: {
    color: colors.accent,
    fontSize: 22,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  summaryNote: { color: colors.ink3, fontSize: 13, marginTop: 6 },
  toast: {
    marginTop: 12,
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  toastText: { color: colors.accentInk, fontSize: 16, fontWeight: "700" },
  plan: { marginTop: 12, gap: 4, borderColor: colors.ink3 },
  listTitle: {
    color: colors.ink2,
    fontSize: 13,
    fontWeight: "600",
    letterSpacing: 0.6,
    textTransform: "uppercase",
    marginTop: 24,
    marginBottom: 10,
  },
});
