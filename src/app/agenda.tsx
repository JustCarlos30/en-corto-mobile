import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  View,
} from "react-native";
import { api } from "../api/client";
import { call } from "../api/errors";
import { useApi } from "../hooks/useApi";
import {
  dayLabel,
  daySummary,
  summaryText as daySummaryText,
  dayTitle,
  shiftDay,
} from "../lib/agenda";
import { formatMoney, mxDay } from "../lib/format";
import { pendingSummary } from "../lib/plans";
import { useUnreadAlerts } from "../state/alerts";
import { useAppEvents, useEventsStatus } from "../state/events";
import { colors, radius, themed } from "../theme/tokens";
import { Button, Card, Empty, ErrorBox, Loading, ui } from "../ui/kit";
import { ChargeRow } from "../ui/rows";
import { Text } from "../ui/Text";

const PLAN_AND_CHARGE_EVENTS = [
  "charge.updated",
  "payment.verified",
  "plan.created",
  "plan.updated",
] as const;

export default function Hoy() {
  // Sin elegir otro día siempre es hoy (también cuando cambia la fecha).
  const [picked, setPicked] = useState<string | null>(null);
  const today = mxDay();
  const day = picked ?? today;
  const agenda = useApi(
    () => call(api.GET("/agenda", { params: { query: { day } } })),
    [day],
  );
  const plans = useApi(
    () =>
      call(
        api.GET("/plans", {
          params: { query: { status: "pending", limit: 50 } },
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

  // El «¡Ya cayó!» a pantalla completa lo muestra ui/YaCayo; aquí solo se recarga.
  useAppEvents(PLAN_AND_CHARGE_EVENTS, (e) => {
    const plan = e.type === "plan.created" || e.type === "plan.updated";
    if (!plan) void agenda.reload({ silent: true });
    if (plan || e.type === "reset") void plans.reload({ silent: true });
  });

  // Al cambiar de día, lo del día anterior no se muestra mientras carga el nuevo.
  const current = agenda.data?.day === day ? agenda.data : undefined;
  const items = current?.items ?? [];
  const sum = daySummary(items);
  const dayText = daySummaryText(sum, formatMoney(sum.confirmedMinor));
  const pendingList = plans.data?.items ?? [];
  const pendingPlans = pendingList.length;
  const summaryText = pendingSummary(pendingList);
  const unread = useUnreadAlerts();
  const isToday = day === today;
  const go = (d: string) => setPicked(d === today ? null : d);

  const header = (
    <View>
      <View style={s.head}>
        <Text style={s.title} accessibilityRole="header">
          {dayTitle(day, today)}
        </Text>
        <View style={s.headRight}>
          <Text
            style={s.live}
            accessibilityLabel={
              live === "open" ? "En vivo" : "Sin conexión en vivo"
            }
          >
            {live === "open" ? "● En vivo" : "○ Reconectando"}
          </Text>
          <Pressable
            onPress={() => router.push("/avisos")}
            accessibilityRole="button"
            accessibilityLabel={
              unread > 0
                ? `Avisos de tus pacientes, ${unread} nuevos`
                : "Avisos de tus pacientes"
            }
            hitSlop={8}
          >
            <Text style={[s.avisos, unread > 0 && s.avisosNew]}>
              {unread > 0 ? `Avisos · ${unread}` : "Avisos"}
            </Text>
          </Pressable>
        </View>
      </View>
      <Text style={s.date}>{dayLabel(day)}</Text>

      <View style={s.nav}>
        <Button
          label="‹ Anterior"
          kind="secondary"
          compact
          hint="Ver el día anterior"
          onPress={() => go(shiftDay(day, -1))}
          style={s.navBtn}
        />
        <Button
          label="Hoy"
          kind={isToday ? "ghost" : "secondary"}
          compact
          disabled={isToday}
          hint="Volver a hoy"
          onPress={() => setPicked(null)}
          style={s.navToday}
        />
        <Button
          label="Siguiente ›"
          kind="secondary"
          compact
          hint="Ver el día siguiente"
          onPress={() => go(shiftDay(day, 1))}
          style={s.navBtn}
        />
      </View>

      {current ? (
        <View style={s.summary} accessible accessibilityLabel={dayText.label}>
          <Text style={s.summaryBig}>{dayText.big}</Text>
          {dayText.money ? (
            <Text style={s.summaryMoney}>{dayText.money}</Text>
          ) : null}
          <Text style={s.summaryNote}>{dayText.note}</Text>
        </View>
      ) : null}

      {pendingPlans > 0 ? (
        <Card
          style={s.plan}
          onPress={() => router.push("/planes")}
          label={`${summaryText.title}. Ver lo que está por aprobar.`}
        >
          <Text style={ui.strong}>{summaryText.title}</Text>
          <Text style={ui.ink2}>{summaryText.text}</Text>
        </Card>
      ) : null}

      {agenda.error && current ? <ErrorBox message={agenda.error} /> : null}
      <View style={s.listHead}>
        <Text style={s.listTitle}>Citas y cobros</Text>
        <View style={s.listBtns}>
          <Button
            label="Reagendar"
            kind="secondary"
            compact
            hint="Mover una cita a otro día u hora"
            onPress={() =>
              router.push({ pathname: "/accion", params: { kind: "mover" } })
            }
          />
          <Button
            label="Nueva cita"
            kind="secondary"
            compact
            hint="Agendar y cobrar sin escribirle a En Corto"
            onPress={() =>
              router.push({
                pathname: "/accion",
                params: { kind: "cobrar", day },
              })
            }
          />
        </View>
      </View>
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
          agenda.loading || (!current && !agenda.error) ? (
            <Loading />
          ) : agenda.error ? (
            <ErrorBox message={agenda.error} onRetry={() => agenda.reload()} />
          ) : (
            <Empty
              title={
                isToday ? "Todavía no hay citas hoy." : "No hay citas este día."
              }
              text="Crea una cita y cóbrala desde aquí. Cuando el banco confirme el pago lo verás con su «¡Ya cayó!»."
            >
              <Button
                label="Crea tu primera cita"
                onPress={() =>
                  router.push({
                    pathname: "/accion",
                    params: { kind: "cobrar", day },
                  })
                }
              />
              <Button
                label="Agrega un paciente"
                kind="secondary"
                onPress={() => router.push("/paciente/nuevo")}
              />
              <Button
                label="Cuenta bancaria y calendario"
                kind="ghost"
                onPress={() => router.push("/conectores")}
              />
            </Empty>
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
            tintColor={colors.accentText}
          />
        }
      />
    </View>
  );
}

const s = themed(() =>
  StyleSheet.create({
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
    headRight: { alignItems: "flex-end", gap: 4 },
    live: { color: colors.ink3, fontSize: 13, fontWeight: "600" },
    avisos: { color: colors.ink2, fontSize: 13, fontWeight: "700" },
    avisosNew: { color: colors.accentText },
    date: { color: colors.ink2, fontSize: 16, marginTop: 2, marginBottom: 12 },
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
      color: colors.accentText,
      fontSize: 22,
      fontWeight: "700",
      fontVariant: ["tabular-nums"],
    },
    summaryNote: { color: colors.ink3, fontSize: 13, marginTop: 6 },
    nav: { flexDirection: "row", gap: 8, marginBottom: 16 },
    navBtn: { flex: 1 },
    navToday: { minWidth: 72 },
    plan: { marginTop: 12, gap: 4, borderColor: colors.ink3 },
    listHead: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginTop: 24,
      marginBottom: 10,
    },
    listBtns: { flexDirection: "row", gap: 8 },
    listTitle: {
      color: colors.ink2,
      fontSize: 13,
      fontWeight: "600",
      letterSpacing: 0.6,
      textTransform: "uppercase",
    },
  }),
);
