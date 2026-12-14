// Planes del asistente. Nada que mueva dinero o le escriba a un paciente pasa
// sin que la operadora toque «Aprobar» aquí (o diga «Sí» en WhatsApp).
import { useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { api } from "../../api/client";
import { call, errorMessage } from "../../api/errors";
import type { Plan, PlanStep } from "../../api/types";
import { useApi, useNow } from "../../hooks/useApi";
import { relativeAgo } from "../../lib/format";
import {
  approvalBody,
  formatCountdown,
  isActionable,
  remainingMs,
  selectableSteps,
  toggleStep,
} from "../../lib/plans";
import { pollUntil } from "../../lib/settle";
import { useAppEvents } from "../../state/events";
import { colors } from "../../theme/tokens";
import {
  Button,
  Card,
  Checkbox,
  Chip,
  Empty,
  ErrorBox,
  Loading,
  Section,
  Title,
  ui,
} from "../../ui/kit";

const STEP_STATE: Record<
  PlanStep["state"],
  { label: string; tone: "ok" | "wait" | "off" | "bad" }
> = {
  pending: { label: "Por aprobar", tone: "wait" },
  done: { label: "Hecho", tone: "ok" },
  failed: { label: "Falló", tone: "bad" },
  skipped: { label: "Omitido", tone: "off" },
};

const PLAN_STATUS: Record<Plan["status"], string> = {
  pending: "Pendiente",
  done: "Aprobado",
  rejected: "Rechazado",
  expired: "Venció",
};

const SOURCE: Record<Plan["source"], string> = {
  assistant: "Lo propuso el asistente",
  app: "Lo armaste en la app",
  patient: "Por un mensaje de un paciente",
};

function StepLine({ step }: { step: PlanStep }) {
  const st = STEP_STATE[step.state];
  return (
    <View style={s.stepLine}>
      <Text style={s.stepN}>{step.n}.</Text>
      <View style={ui.grow}>
        <Text style={ui.ink}>{step.summary}</Text>
        {step.result ? <Text style={ui.ink3}>{step.result}</Text> : null}
      </View>
      <Chip label={st.label} tone={st.tone} />
    </View>
  );
}

function PendingPlan({
  plan,
  onChanged,
  highlight,
}: {
  plan: Plan;
  onChanged: (p: Plan | null) => void;
  highlight?: boolean;
}) {
  const now = useNow();
  const open = selectableSteps(plan);
  const [selected, setSelected] = useState<Set<number>>(() => new Set(open));
  const [busy, setBusy] = useState<"approve" | "reject" | null>(null);
  const [confirmReject, setConfirmReject] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const left = remainingMs(plan, now);
  const actionable = isActionable(plan, now);
  const chosen = open.filter((n) => selected.has(n)).length;

  async function approve(all: boolean) {
    const body = approvalBody(plan, all ? new Set(open) : selected);
    if (!body) return;
    setBusy("approve");
    setError(null);
    try {
      const r = await call(
        api.POST("/plans/{id}/approve", {
          params: { path: { id: plan.id } },
          body,
        }),
      );
      onChanged(r.plan);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  async function reject() {
    setBusy("reject");
    setError(null);
    try {
      await call(
        api.POST("/plans/{id}/reject", { params: { path: { id: plan.id } } }),
      );
      onChanged(null);
    } catch (e) {
      setError(errorMessage(e));
      setBusy(null);
    }
  }

  return (
    <Card style={highlight ? { ...s.planCard, ...s.planFocus } : s.planCard}>
      <View style={s.planHead}>
        <Text style={ui.ink2}>{SOURCE[plan.source]}</Text>
        <Text
          style={[s.countdown, left < 60_000 && s.countdownLow]}
          accessibilityLabel={
            actionable ? `Vence en ${formatCountdown(left)}` : "Venció"
          }
        >
          {left > 0 ? `Vence en ${formatCountdown(left)}` : "Venció"}
        </Text>
      </View>

      <Text style={s.planLead}>
        {open.length === 1 ? "Este es el paso. " : `Son ${open.length} pasos. `}
        Elige cuáles apruebas; nada se manda antes.
      </Text>

      {plan.steps.map((step) =>
        step.state === "pending" ? (
          <Checkbox
            key={step.n}
            checked={selected.has(step.n)}
            onToggle={() => setSelected((sel) => toggleStep(sel, step.n))}
            disabled={!actionable || !!busy}
            label={`Paso ${step.n}: ${step.summary}`}
          >
            <Text style={ui.ink}>
              <Text style={s.stepN}>{step.n}. </Text>
              {step.summary}
            </Text>
          </Checkbox>
        ) : (
          <StepLine key={step.n} step={step} />
        ),
      )}

      {plan.missing?.length ? (
        <View style={s.missing}>
          <Text style={s.missingTitle}>Me falta para cobrar</Text>
          {plan.missing.map((m) => (
            <Text key={m.query} style={ui.ink2}>
              «{m.query}»: {m.reason}
            </Text>
          ))}
        </View>
      ) : null}

      {error ? <ErrorBox message={error} /> : null}

      {actionable ? (
        confirmReject ? (
          <View style={s.actions}>
            <Text style={ui.ink}>
              ¿Descartar el plan? No se hace ningún paso.
            </Text>
            <Button
              label="Sí, rechazar"
              kind="danger"
              onPress={reject}
              busy={busy === "reject"}
            />
            <Button
              label="No, volver"
              kind="ghost"
              onPress={() => setConfirmReject(false)}
              disabled={!!busy}
            />
          </View>
        ) : (
          <View style={s.actions}>
            <Button
              label={open.length > 1 ? "Aprobar todo" : "Aprobar"}
              hint="Ejecuta todos los pasos del plan"
              onPress={() => approve(true)}
              busy={busy === "approve"}
              disabled={!!busy}
            />
            {open.length > 1 ? (
              <Button
                label={`Aprobar seleccionados (${chosen})`}
                kind="secondary"
                hint="Ejecuta solo los pasos marcados"
                onPress={() => approve(false)}
                disabled={!!busy || chosen === 0 || chosen === open.length}
              />
            ) : null}
            <Button
              label="Rechazar"
              kind="ghost"
              onPress={() => setConfirmReject(true)}
              disabled={!!busy}
            />
          </View>
        )
      ) : (
        <Text style={ui.ink3}>
          Este plan ya no se puede aprobar. Pídele al asistente uno nuevo.
        </Text>
      )}
    </Card>
  );
}

/** Aprobado pero el worker sigue ejecutando: llega `plan.updated`. */
function RunningPlan({ plan }: { plan: Plan }) {
  return (
    <Card style={s.planCard}>
      <Text style={ui.strong}>Aprobado. Lo estoy haciendo…</Text>
      {plan.steps.map((st) => (
        <StepLine key={st.n} step={st} />
      ))}
      <Loading label="Te muestro el resultado en cuanto termine." />
    </Card>
  );
}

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
  /** Planes aprobados que el worker todavía ejecuta (siguen `pending`). */
  const [running, setRunning] = useState<Map<string, Plan>>(new Map());
  const polls = useRef(new Map<string, AbortController>());
  useEffect(() => {
    const map = polls.current;
    return () => {
      for (const c of map.values()) c.abort();
    };
  }, []);

  const finish = (p: Plan) => {
    polls.current.get(p.id)?.abort();
    polls.current.delete(p.id);
    setRunning((m) => {
      if (!m.has(p.id)) return m;
      const next = new Map(m);
      next.delete(p.id);
      return next;
    });
    setJustDone(p.status === "done" ? p : null);
  };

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
      const { planId, status } = e.data as { planId: string; status: string };
      if (focusId === planId) void focused.reload({ silent: true });
      if (status !== "pending" && running.has(planId))
        void fetchPlan(planId).then(finish, () => {});
    }
    if (e.type === "reset") void focused.reload({ silent: true });
  });

  function waitFor(p: Plan) {
    setRunning((m) => new Map(m).set(p.id, p));
    const ctl = new AbortController();
    polls.current.set(p.id, ctl);
    void pollUntil(
      () => fetchPlan(p.id),
      (x) => x.status !== "pending",
      { signal: ctl.signal, intervalMs: 3000, timeoutMs: 60_000 },
    ).then(({ value }) => {
      if (ctl.signal.aborted) return;
      if (value) finish(value);
      else finish(p);
      reloadAll();
    });
  }

  // Al llegar un plan nuevo deja de mostrarse el resultado anterior.
  const firstId = pending.data?.items[0]?.id;
  useEffect(() => {
    if (firstId) setJustDone(null);
  }, [firstId]);

  const reloadAll = () => {
    void pending.reload();
    void recent.reload({ silent: true });
  };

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
          tintColor={colors.accent}
        />
      }
    >
      <Title sub="Revisa cada paso. Solo se hace lo que apruebes.">
        Planes
      </Title>

      {focused.data && focused.data.status !== "pending" ? (
        <Card style={s.result}>
          <Text style={ui.strong}>
            Ese plan ya no está por aprobar: {PLAN_STATUS[focused.data.status]}.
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
        pending.data.items.map((p) => {
          const r = running.get(p.id);
          if (r) return <RunningPlan key={p.id} plan={r} />;
          return (
            <PendingPlan
              key={p.id}
              plan={p}
              highlight={p.id === focusId}
              onChanged={(updated) => {
                if (updated?.status === "pending") waitFor(updated);
                else setJustDone(updated);
                reloadAll();
              }}
            />
          );
        })
      ) : (
        <Empty
          title="No hay planes por aprobar."
          text="Cuando le pidas algo al asistente (por aquí o por WhatsApp), su plan aparecerá aquí."
        />
      )}

      {history.length ? (
        <Section title="Recientes">
          {history.map((p) => (
            <Card key={p.id} style={s.histCard}>
              <View style={s.planHead}>
                <Text style={ui.ink2}>{relativeAgo(p.createdAt)}</Text>
                <Chip
                  label={PLAN_STATUS[p.status]}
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

const s = StyleSheet.create({
  planCard: { gap: 6, marginBottom: 12, borderColor: colors.ink3 },
  planFocus: { borderColor: colors.accent },
  planHead: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  planLead: { color: colors.ink2, fontSize: 15, marginVertical: 6 },
  countdown: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  countdownLow: { color: colors.danger },
  stepLine: {
    flexDirection: "row",
    gap: 8,
    alignItems: "flex-start",
    paddingVertical: 6,
  },
  stepN: { color: colors.ink3, fontWeight: "700" },
  missing: {
    borderTopColor: colors.line,
    borderTopWidth: 1,
    paddingTop: 10,
    marginTop: 6,
    gap: 4,
  },
  missingTitle: { color: colors.ink, fontWeight: "600", fontSize: 15 },
  actions: { gap: 10, marginTop: 12 },
  result: { gap: 4, marginBottom: 12, borderColor: colors.accent },
  histCard: { gap: 4 },
});
