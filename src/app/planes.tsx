// Planes por aprobar. Puede haber varios a la vez: el tuyo y un «mover cita» por
// cada paciente que lo pidió. Nada que mueva dinero o le escriba a un paciente
// pasa sin que la operadora toque «Aprobar» aquí.
import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { api } from "../api/client";
import { call } from "../api/errors";
import type { Plan } from "../api/types";
import { useApi } from "../hooks/useApi";
import { relativeAgo } from "../lib/format";
import {
  planStatusLabel,
  planTouchedByCharge,
  sortPending,
} from "../lib/plans";
import { useAppEvents } from "../state/events";
import { colors, themed } from "../theme/tokens";
import { Card, Empty, ErrorBox, Loading, Title, ui } from "../ui/kit";
import { PlanCard, StepLine } from "../ui/PlanCard";
import { Text } from "../ui/Text";

export default function Planes() {
  const { plan: focusId } = useLocalSearchParams<{ plan?: string }>();
  const pending = useApi(
    () => call(api.GET("/plans", { params: { query: { status: "pending" } } })),
    [],
  );
  const recent = useApi(
    () => call(api.GET("/plans", { params: { query: { limit: 10 } } })),
    [],
  );
  const [justDone, setJustDone] = useState<Plan | null>(null);
  const fetchPlan = (id: string) =>
    call(api.GET("/plans/{id}", { params: { path: { id } } }));

  // Abierto desde un aviso: el plan puede ya no estar pendiente.
  const focused = useApi(
    () => (focusId ? fetchPlan(focusId) : Promise.resolve(null)),
    [focusId],
  );

  useAppEvents(["plan.created", "plan.updated"], (e) => {
    void pending.reload({ silent: true });
    void recent.reload({ silent: true });
    if (e.type === "plan.updated") {
      const { planId } = e.data as { planId: string };
      if (focusId === planId) void focused.reload({ silent: true });
    }
    if (e.type === "reset") void focused.reload({ silent: true });
  });

  // Un pago no publica `plan.updated`: con el cobro cambia el `chargeState`
  // de los pasos ya hechos.
  useAppEvents(["charge.updated", "payment.verified"], (e) => {
    if (e.type === "reset") return;
    const { chargeId } = e.data as { chargeId?: string };
    if (
      (recent.data?.items ?? []).some((p) => planTouchedByCharge(p, chargeId))
    )
      void recent.reload({ silent: true });
    if (focused.data && planTouchedByCharge(focused.data, chargeId))
      void focused.reload({ silent: true });
  });

  // Al llegar un plan nuevo deja de mostrarse el resultado anterior.
  const firstId = pending.data?.items[0]?.id;
  useEffect(() => {
    if (firstId) setJustDone(null);
  }, [firstId]);

  const reloadAll = () => {
    void pending.reload();
    void recent.reload({ silent: true });
  };

  const count = pending.data?.items.length ?? 0;
  const history = (recent.data?.items ?? []).filter(
    (p) => p.status !== "pending" && p.id !== justDone?.id,
  );

  return (
    <ScrollView
      style={ui.page}
      contentContainerStyle={ui.pad}
      refreshControl={
        <RefreshControl
          refreshing={pending.refreshing}
          onRefresh={reloadAll}
          tintColor={colors.accentText}
        />
      }
    >
      <Title
        sub={
          count > 1
            ? `${count} propuestas. Cada una se aprueba por separado.`
            : "Lo que propone tu equipo y lo que piden tus clientes."
        }
      >
        Por aprobar
      </Title>

      {focused.data && focused.data.status !== "pending" ? (
        <Card style={s.result}>
          <Text style={ui.strong}>
            Eso ya no está por aprobar:{" "}
            {planStatusLabel(focused.data, Date.now()).toLowerCase()}.
          </Text>
        </Card>
      ) : null}

      {justDone ? (
        <Card style={s.result}>
          <Text style={ui.strong}>Hecho</Text>
          {justDone.steps.map((st) => (
            <StepLine key={st.n} step={st} />
          ))}
        </Card>
      ) : null}

      {pending.loading ? (
        <Loading />
      ) : pending.error ? (
        <ErrorBox message={pending.error} onRetry={() => pending.reload()} />
      ) : pending.data?.items.length ? (
        sortPending(pending.data.items).map((p) => (
          <PlanCard
            key={p.id}
            plan={p}
            highlight={p.id === focusId}
            onStale={() => reloadAll()}
            onSettled={(done) => {
              setJustDone(done?.status === "done" ? done : null);
              reloadAll();
            }}
          />
        ))
      ) : (
        <Empty
          title="Nada por aprobar."
          text="Aquí llega lo que proponga tu equipo y los cambios de cita que pidan tus clientes."
        />
      )}

      {history.length ? (
        <View style={s.hist}>
          <Text style={s.h2} accessibilityRole="header">
            Ya resueltas
          </Text>
          {history.map((p) => (
            <View key={p.id} style={s.histItem}>
              <View style={s.planHead}>
                <Text style={s.histStatus}>
                  {planStatusLabel(p, Date.now())}
                </Text>
                <Text style={s.histWhen}>{relativeAgo(p.createdAt)}</Text>
              </View>
              {p.steps.map((st) => (
                <StepLine key={st.n} step={st} />
              ))}
            </View>
          ))}
        </View>
      ) : null}
    </ScrollView>
  );
}

const s = themed(() =>
  StyleSheet.create({
    planHead: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
    },
    result: { gap: 4, marginBottom: 12, borderColor: colors.accent },
    hist: { marginTop: 28 },
    h2: { color: colors.ink, fontSize: 17, fontWeight: "700", marginBottom: 4 },
    histItem: {
      paddingVertical: 14,
      borderTopWidth: 1,
      borderTopColor: colors.line,
      gap: 8,
    },
    histStatus: { color: colors.ink2, fontSize: 13, fontWeight: "600" },
    histWhen: { color: colors.ink3, fontSize: 13 },
  }),
);
