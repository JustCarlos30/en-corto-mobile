// Tarjeta de un plan: pasos, aprobar o rechazar, cuenta regresiva y el estado
// «lo estoy haciendo». La usan Planes, el chat y las acciones rápidas, así que
// se comporta igual en todos. Puede haber varios planes pendientes a la vez
// (el tuyo y un «mover cita» por cada paciente que lo pidió). Cada paso dice
// qué agente del equipo lo propone. Nada que mueva dinero o le escriba a un
// paciente pasa sin que la operadora toque «Aprobar».
import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { api } from "../api/client";
import { ApiError, call, errorMessage } from "../api/errors";
import type { Plan, PlanStep } from "../api/types";
import { useApi, useNow } from "../hooks/useApi";
import { agentForMissing, agentForStep } from "../lib/agents";
import { stepDetail } from "../lib/chat-blocks";
import {
  approvalBody,
  formatCountdown,
  isActionable,
  PLAN_STALE_MESSAGE,
  planEndedTitle,
  planOrigin,
  planTouchedByCharge,
  remainingMs,
  selectableSteps,
  stepParts,
} from "../lib/plans";
import {
  FOLD_FROM,
  groupNote,
  groupSteps,
  groupTone,
  STEP_ICON,
  stepCount,
  stepNote,
  stepTone,
} from "../lib/process";
import { pollUntil } from "../lib/settle";
import { push } from "../push";
import { useAppEvents } from "../state/events";
import { colors, themed } from "../theme/tokens";
import { AgentTag } from "./AgentAvatar";
import { Button, Card, Chip, ErrorBox, ui } from "./kit";
import { PickBox, ProcessFold, ProcessRow, Working } from "./Process";
import { Text } from "./Text";

/** Elegir pasos por aprobar: cuáles están marcados y cómo cambiarlos. */
interface Pick {
  selected: ReadonlySet<number>;
  set: (ns: readonly number[], on: boolean) => void;
  disabled: boolean;
}

function StepRow({
  step,
  status,
  running,
  pick,
  child,
  last,
}: {
  step: PlanStep;
  status: Plan["status"];
  running?: boolean;
  pick?: Pick;
  /** Dentro de un grupo abierto: sin la cara del agente. */
  child?: boolean;
  last?: boolean;
}) {
  const tone = stepTone(step, status, running);
  // Lo que se dijo al ejecutarlo: plegado, porque la etapa ya dice en qué va.
  const result = stepDetail(step);
  const { title, detail } = stepParts(step.summary);
  return (
    <ProcessRow
      agent={child ? undefined : agentForStep(step).id}
      icon={child ? STEP_ICON[step.kind] : undefined}
      text={title}
      detail={detail}
      note={stepNote(step, status, running)}
      tone={tone}
      last={last}
      right={
        pick && step.state === "pending" ? (
          <PickBox
            checked={pick.selected.has(step.n)}
            onToggle={() => pick.set([step.n], !pick.selected.has(step.n))}
            disabled={pick.disabled}
            label={`Paso ${step.n}: ${title}${detail ? `, ${detail}` : ""}`}
          />
        ) : undefined
      }
    >
      {result ? <StepResult text={result.text} open={result.open} /> : null}
    </ProcessRow>
  );
}

/**
 * El texto de cuando se ejecutó el paso. Un aviso va a la vista; lo demás,
 * detrás de «Ver detalle» (plegado al abrir).
 */
function StepResult({ text, open }: { text: string; open: boolean }) {
  const [shown, setShown] = useState(false);
  if (open) return <Text style={s.warn}>{text}</Text>;
  return (
    <View>
      <Pressable
        onPress={() => setShown((v) => !v)}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityState={{ expanded: shown }}
        accessibilityLabel={shown ? "Ocultar detalle" : "Ver detalle"}
        style={s.detailToggle}
      >
        <Text style={s.detailToggleText}>
          {shown ? "Ocultar detalle" : "Ver detalle"}
        </Text>
      </Pressable>
      {shown ? <Text style={s.result}>{text}</Text> : null}
    </View>
  );
}

/**
 * Los pasos de un plan como proceso: quién hace cada uno y en qué va. Cuatro o
 * más pasos seguidos del mismo tipo se pliegan en un renglón («12 cobros CoDi»)
 * que se abre al tocarlo.
 */
export function PlanSteps({
  plan,
  running,
  pick,
  foldFrom = FOLD_FROM,
}: {
  plan: Plan;
  /** Ya se aprobó y el worker lo está ejecutando. */
  running?: boolean;
  pick?: Pick;
  /** Desde cuántos pasos iguales se pliegan (el resultado pliega desde dos). */
  foldFrom?: number;
}) {
  const groups = groupSteps(plan.steps);
  return (
    <View style={s.steps}>
      {groups.map((g, gi) => {
        const lastGroup = gi === groups.length - 1;
        if (g.steps.length < foldFrom)
          return g.steps.map((st, i) => (
            <StepRow
              key={st.n}
              step={st}
              status={plan.status}
              running={running}
              pick={pick}
              last={lastGroup && i === g.steps.length - 1}
            />
          ));
        const open = g.steps
          .filter((st) => st.state === "pending")
          .map((st) => st.n);
        const chosen = pick ? open.filter((n) => pick.selected.has(n)) : [];
        const title = stepCount(g.kind, g.steps.length);
        return (
          <ProcessFold
            key={g.key}
            agent={g.agent}
            title={title}
            last={lastGroup}
            tone={groupTone(
              g.steps.map((st) => stepTone(st, plan.status, running)),
            )}
            note={groupNote(
              g.steps.map((st) => stepNote(st, plan.status, running)),
            )}
            right={
              pick && open.length ? (
                <PickBox
                  checked={chosen.length === open.length}
                  partial={chosen.length > 0 && chosen.length < open.length}
                  onToggle={() => pick.set(open, chosen.length !== open.length)}
                  disabled={pick.disabled}
                  label={`${title}: todos`}
                />
              ) : undefined
            }
          >
            {g.steps.map((st, i) => (
              <StepRow
                key={st.n}
                step={st}
                status={plan.status}
                running={running}
                pick={pick}
                child
                last={i === g.steps.length - 1}
              />
            ))}
          </ProcessFold>
        );
      })}
    </View>
  );
}

/** Un paso suelto con su agente y su estado (historial y listas). */
export function StepLine({ step }: { step: PlanStep }) {
  return <StepRow step={step} status="done" last />;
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
          ? "Tu cliente pidió este cambio. Si lo apruebas, la cita se mueve; si no, sigue igual."
          : "Nada se hace hasta que lo apruebes."}
      </Text>

      <PlanSteps
        plan={plan}
        pick={{
          selected,
          disabled: !actionable || !!busy,
          set: (ns, on) =>
            setSelected((sel) => {
              const next = new Set(sel);
              for (const n of ns) on ? next.add(n) : next.delete(n);
              return next;
            }),
        }}
      />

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
              label={
                open.length === 1
                  ? "Aprobar"
                  : chosen === open.length
                    ? "Aprobar todo"
                    : chosen === 0
                      ? "Elige qué aprobar"
                      : `Aprobar ${chosen} de ${open.length}`
              }
              hint={
                chosen === open.length
                  ? "Hace todo lo que propone"
                  : "Hace solo los pasos marcados"
              }
              onPress={() => approve(chosen === open.length)}
              busy={busy === "approve"}
              disabled={!!busy || chosen === 0}
            />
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
      <Text style={ui.strong}>Aprobado</Text>
      <PlanSteps plan={plan} running />
      <Working agent="en-corto" text="Te aviso aquí en cuanto termine." />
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
  // El resultado va sobre el fondo, sin tarjeta: un título corto y los pasos
  // con su marca; los repetidos, plegados («4 citas nuevas»).
  return (
    <View style={s.summary}>
      <Text style={s.summaryTitle}>{title}</Text>
      <PlanSteps plan={plan} foldFrom={2} />
    </View>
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
  // Un pago no publica `plan.updated`: el estado del cobro de sus pasos
  // (`chargeState`) cambia con `charge.updated` / `payment.verified`.
  useAppEvents(["charge.updated", "payment.verified"], (e) => {
    if (e.type === "reset" || !plan.data) return;
    const { chargeId } = e.data as { chargeId?: string };
    if (planTouchedByCharge(plan.data, chargeId))
      void plan.reload({ silent: true });
  });

  if (plan.loading)
    return <Working agent="en-corto" text="Cargando lo que propone…" />;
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
    steps: { marginTop: 8 },
    planCard: { gap: 6, marginBottom: 12 },
    planFocus: { borderColor: colors.accent },
    planHead: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
    },
    planLead: { color: colors.ink3, fontSize: 13, marginTop: 2 },
    countdown: {
      color: colors.ink,
      fontSize: 14,
      fontWeight: "700",
      fontVariant: ["tabular-nums"],
    },
    countdownLow: { color: colors.danger },
    result: { color: colors.ink3, fontSize: 13, lineHeight: 18, marginTop: 2 },
    detailToggle: { alignSelf: "flex-start", marginTop: 2 },
    detailToggleText: { color: colors.ink3, fontSize: 12, fontWeight: "600" },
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
    summary: {
      marginBottom: 12,
      paddingLeft: 12,
      borderLeftWidth: 2,
      borderLeftColor: colors.line,
    },
    summaryTitle: { color: colors.ink3, fontSize: 13, fontWeight: "600" },
  }),
);
