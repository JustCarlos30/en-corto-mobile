// Tarjeta de un plan del asistente: pasos, aprobar o rechazar, cuenta regresiva
// y el estado «lo estoy haciendo». La usan Planes y el chat, así que se
// comporta igual en los dos. Nada que mueva dinero o le escriba a un paciente
// pasa sin que la operadora toque «Aprobar» (o diga «Sí» en WhatsApp).
import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { api } from "../api/client";
import { call, errorMessage } from "../api/errors";
import type { Plan, PlanStep } from "../api/types";
import { useApi, useNow } from "../hooks/useApi";
import {
  approvalBody,
  formatCountdown,
  isActionable,
  remainingMs,
  selectableSteps,
  toggleStep,
} from "../lib/plans";
import { pollUntil } from "../lib/settle";
import { useAppEvents } from "../state/events";
import { colors } from "../theme/tokens";
import { Button, Card, Checkbox, Chip, ErrorBox, Loading, ui } from "./kit";

const STEP_STATE: Record<
  PlanStep["state"],
  { label: string; tone: "ok" | "wait" | "off" | "bad" }
> = {
  pending: { label: "Por aprobar", tone: "wait" },
  done: { label: "Hecho", tone: "ok" },
  failed: { label: "Falló", tone: "bad" },
  skipped: { label: "Omitido", tone: "off" },
};

export const PLAN_STATUS: Record<Plan["status"], string> = {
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

export function StepLine({ step }: { step: PlanStep }) {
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

/**
 * Un plan pendiente con todo su ciclo: aprobar o rechazar y, si el worker
 * tarda, «lo estoy haciendo» hasta que llegue `plan.updated` (con sondeo de
 * respaldo). `onSettled` recibe el plan ya resuelto, o `null` si se rechazó.
 */
export function PlanCard({
  plan,
  highlight,
  onSettled,
}: {
  plan: Plan;
  highlight?: boolean;
  onSettled?: (plan: Plan | null) => void;
}) {
  const [running, setRunning] = useState<Plan | null>(null);
  const poll = useRef<AbortController | null>(null);
  const settled = useRef(onSettled);
  settled.current = onSettled;
  useEffect(() => () => poll.current?.abort(), []);

  const fetchPlan = () =>
    call(api.GET("/plans/{id}", { params: { path: { id: plan.id } } }));

  function finish(p: Plan | null) {
    poll.current?.abort();
    poll.current = null;
    setRunning(null);
    settled.current?.(p);
  }

  function waitFor(p: Plan) {
    setRunning(p);
    poll.current?.abort();
    const ctl = new AbortController();
    poll.current = ctl;
    void pollUntil(fetchPlan, (x) => x.status !== "pending", {
      signal: ctl.signal,
      intervalMs: 3000,
      timeoutMs: 60_000,
    }).then(({ value }) => {
      if (ctl.signal.aborted) return;
      finish(value ?? p);
    });
  }

  useAppEvents(["plan.updated"], (e) => {
    if (!running || e.type === "reset") return;
    const { planId, status } = e.data as { planId: string; status: string };
    if (planId === plan.id && status !== "pending")
      void fetchPlan().then(finish, () => {});
  });

  if (running) return <RunningPlan plan={running} />;
  return (
    <PendingPlan
      plan={plan}
      highlight={highlight}
      onChanged={(updated) => {
        if (updated?.status === "pending") waitFor(updated);
        else finish(updated);
      }}
    />
  );
}

/** Cómo quedó un plan que ya no está por aprobar. */
export function PlanSummary({ plan }: { plan: Plan }) {
  const title =
    plan.status === "done"
      ? "Listo. Así quedó:"
      : plan.status === "rejected"
        ? "Plan rechazado. No se hizo nada."
        : "Este plan venció. Pídele al asistente uno nuevo.";
  return (
    <Card style={plan.status === "done" ? s.result : s.planCard}>
      <Text style={ui.strong}>{title}</Text>
      {plan.steps.map((st) => (
        <StepLine
          key={st.n}
          step={
            plan.status !== "done" && st.state === "pending"
              ? { ...st, state: "skipped" }
              : st
          }
        />
      ))}
    </Card>
  );
}

/**
 * El plan de un mensaje del chat, dentro de la conversación: se pide por id y
 * se mantiene al día con `plan.created` / `plan.updated`.
 */
export function InlinePlan({ planId }: { planId: string }) {
  const plan = useApi(
    () => call(api.GET("/plans/{id}", { params: { path: { id: planId } } })),
    [planId],
  );
  useAppEvents(["plan.created", "plan.updated"], (e) => {
    if (e.type === "reset") {
      void plan.reload({ silent: true });
      return;
    }
    const id = (e.data as { planId?: string }).planId;
    if (id === planId) void plan.reload({ silent: true });
  });

  if (plan.loading) return <Loading label="Cargando el plan…" />;
  if (!plan.data)
    return (
      <ErrorBox
        message={plan.error ?? "No pude cargar el plan."}
        onRetry={() => plan.reload()}
      />
    );
  if (plan.data.status !== "pending") return <PlanSummary plan={plan.data} />;
  return (
    <PlanCard
      key={plan.data.id}
      plan={plan.data}
      onSettled={(p) => {
        if (p) plan.setData(() => p);
        void plan.reload({ silent: true });
      }}
    />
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
});
