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
import { planStatusLabel, sortPending } from "../lib/plans";
import { useAppEvents } from "../state/events";
import { colors, themed } from "../theme/tokens";
import {
  Card,
  Chip,
  Empty,
  ErrorBox,
  Loading,
  Section,
  Title,
  ui,
} from "../ui/kit";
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
            ? `Hay ${count} cosas por aprobar. Cada una se aprueba por separado.`
            : "Revisa lo que propone tu equipo. Solo se hace lo que apruebes."
        }
      >
        Tu equipo propone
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
          <Text style={ui.strong}>Listo. Así quedó:</Text>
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
          title="No hay nada por aprobar."
          text="Cuando tu equipo proponga algo, o un paciente pida cambiar su cita, lo verás aquí. Nada se hace sin tu sí."
        />
      )}

      {history.length ? (
        <Section title="Recientes">
          {history.map((p) => (
            <Card key={p.id} style={s.histCard}>
              <View style={s.planHead}>
                <Text style={ui.ink2}>{relativeAgo(p.createdAt)}</Text>
                <Chip
                  label={planStatusLabel(p, Date.now())}
                  tone={p.status === "done" ? "ok" : "off"}
                />
              </View>
              {p.steps.map((st) => (
                <StepLine key={st.n} step={st} />
              ))}
            </Card>
          ))}
        </Section>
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
    histCard: { gap: 4 },
  }),
);
