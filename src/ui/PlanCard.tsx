// Tarjeta de un plan: pasos, aprobar o rechazar, cuenta regresiva y el estado
// «lo estoy haciendo». La usan Planes, el chat y las acciones rápidas, así que
// se comporta igual en todos. Puede haber varios planes pendientes a la vez
// (el tuyo y un «mover cita» por cada paciente que lo pidió). Cada paso dice
// qué agente del equipo lo propone. Nada que mueva dinero o le escriba a un
// paciente pasa sin que la operadora toque «Aprobar».
import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { api } from "../api/client";
import { ApiError, call, errorMessage } from "../api/errors";
import type { Plan, PlanStep } from "../api/types";
import { useApi, useNow } from "../hooks/useApi";
import { agentForMissing, agentForStep } from "../lib/agents";
import {
  approvalBody,
  formatCountdown,
  isActionable,
  isWarning,
  PLAN_STALE_MESSAGE,
  plainText,
  planEndedTitle,
  planOrigin,
  remainingMs,
  selectableSteps,
  stepBadge,
  toggleStep,
} from "../lib/plans";
import { pollUntil } from "../lib/settle";
import { push } from "../push";
import { useAppEvents } from "../state/events";
import { colors, themed } from "../theme/tokens";
import { AgentTag } from "./AgentAvatar";
import { Button, Card, Checkbox, Chip, ErrorBox, Loading, ui } from "./kit";
import { Text } from "./Text";

/** Quién propone el paso: el agente según el tipo de paso (lib/agents.ts). */
function StepAgent({ step }: { step: PlanStep }) {
  return (
    <View style={s.agent}>
      <AgentTag id={agentForStep(step).id} />
    </View>
  );
}

export function StepLine({ step }: { step: PlanStep }) {
  const st = stepBadge(step);
  const warn = isWarning(step);
  // Una etapa larga («Mandado, esperando al banco») va debajo, no aprieta el texto.
  const long = st.label.length > 12;
  // «Programado para HH:MM» ya lo dice la etapa: no se repite en el resultado.
  const result =
    step.result && !/^Programado para/.test(step.result) ? step.result : null;
  return (
    <View style={s.stepLine}>
      <Text style={s.stepN}>{step.n}.</Text>
      <View style={ui.grow}>
        <Text style={ui.ink}>{step.summary}</Text>
        {result ? (
          <Text style={warn ? s.warn : ui.ink3}>{plainText(result)}</Text>
        ) : null}
        {long ? (
          <View style={s.stage}>
            <Chip label={st.label} tone={st.tone} />
          </View>
        ) : null}
        <StepAgent step={step} />
      </View>
      {long ? null : <Chip label={st.label} tone={st.tone} />}
    </View>
  );
}

function PendingPlan({
  plan,
  onChanged,
  onStale,
  highlight,
}: {
  plan: Plan;
  onChanged: (p: Plan | null) => void;
  /** 409: venció, ya se decidió o lo reemplazó otro plan. */
  onStale: () => void;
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
      push.dismissPlan(plan.id);
      onChanged(r.plan);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        push.dismissPlan(plan.id);
        setError(PLAN_STALE_MESSAGE);
        onStale();
      } else setError(errorMessage(e));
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
      push.dismissPlan(plan.id);
      onChanged(null);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        push.dismissPlan(plan.id);
        setError(PLAN_STALE_MESSAGE);
        onStale();
      } else setError(errorMessage(e));
      setBusy(null);
    }
  }

  const origin = planOrigin(plan);

  return (
    <Card style={highlight ? { ...s.planCard, ...s.planFocus } : s.planCard}>
      <View style={s.planHead}>
        {origin.patientRequest ? (
          <Chip label={origin.label} tone="wait" />
        ) : (
          <Text style={ui.ink2}>{origin.label}</Text>
        )}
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
        {origin.patientRequest
          ? "Tu paciente pidió este cambio. Si lo apruebas, la cita se mueve; si no, sigue igual."
          : open.length === 1
            ? "Nada se hace hasta que lo apruebes."
            : `Tu equipo propone ${open.length} cosas. Elige cuáles apruebas; nada se hace antes.`}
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
            <StepAgent step={step} />
          </Checkbox>
        ) : (
          <StepLine key={step.n} step={step} />
        ),
      )}

      {plan.missing?.length ? (
        <View style={s.missing}>
          <Text style={s.missingTitle}>Lo que no pude resolver</Text>
          <AgentTag id={agentForMissing().id} />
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
            <Text style={ui.ink}>¿Rechazarlo? No se hace ningún paso.</Text>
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
              hint="Hace todo lo que propone"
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
          Esto ya no se puede aprobar. Pídele a En Corto uno nuevo.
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
  onStale,
}: {
  plan: Plan;
  highlight?: boolean;
  onSettled?: (plan: Plan | null) => void;
  /** El servidor dijo 409: este plan ya no está vigente; conviene recargar. */
  onStale?: () => void;
}) {
  const [running, setRunning] = useState<Plan | null>(null);
  const poll = useRef<AbortController | null>(null);
  const settled = useRef(onSettled);
  settled.current = onSettled;
  const stale = useRef(onStale);
  stale.current = onStale;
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
      onStale={() => stale.current?.()}
      onChanged={(updated) => {
        if (updated?.status === "pending") waitFor(updated);
        else finish(updated);
      }}
    />
  );
}

/** Cómo quedó un plan que ya no está por aprobar. */
export function PlanSummary({ plan }: { plan: Plan }) {
  const title = planEndedTitle(plan, Date.now());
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

  if (plan.loading) return <Loading label="Cargando…" />;
  if (!plan.data)
    return (
      <ErrorBox
        message={plan.error ?? "No pude cargar esto."}
        onRetry={() => plan.reload()}
      />
    );
  if (plan.data.status !== "pending") return <PlanSummary plan={plan.data} />;
  return (
    <PlanCard
      key={plan.data.id}
      plan={plan.data}
      onStale={() => void plan.reload({ silent: true })}
      onSettled={(p) => {
        if (p) plan.setData(() => p);
        void plan.reload({ silent: true });
      }}
    />
  );
}

const s = themed(() =>
  StyleSheet.create({
    stage: { alignSelf: "flex-start", marginTop: 6 },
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
    agent: { marginTop: 6 },
    warn: { color: colors.danger, fontSize: 13, lineHeight: 18 },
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
  }),
);
