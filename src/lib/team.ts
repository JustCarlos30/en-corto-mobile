// Lo que hace el equipo, armado solo con datos que la API ya da: los planes
// (con sus pasos y estados) y los pagos que confirmó el banco. No hay un
// historial de «tareas» en el backend: cada paso de un plan ES una tarea, y
// cada pago confirmado es trabajo de El Banco. La hora de un paso es la del plan
// (el backend no guarda la hora de cada paso).
import type { Payment, Plan, PlanStep } from "../api/types";
import { type AgentId, agentById, agentForStep } from "./agents";
import { formatMoney } from "./format";
import { plainText, stepBadge } from "./plans";

export type AgentActivity = "escribiendo" | "propone" | "en-espera";

export interface AgentState {
  id: AgentId;
  activity: AgentActivity;
  /** Pasos por aprobar de este agente (0 si solo está escribiendo). */
  pending: number;
}

/** El orden del equipo arriba del chat: En Corto al centro, el resto alrededor. */
export const TEAM_ORDER: readonly AgentId[] = [
  "agenda",
  "recordatorio",
  "en-corto",
  "banco",
  "memoria",
  "quien",
];

/**
 * Quién está trabajando ahora: En Corto «escribiendo» mientras espera su
 * respuesta, y cada agente con pasos por aprobar «propone». Los demás, en espera.
 */
export function teamActivity(
  pendingPlans: readonly Plan[],
  waitingReply: boolean,
): AgentState[] {
  const counts = new Map<AgentId, number>();
  for (const p of pendingPlans) {
    if (p.status !== "pending") continue;
    for (const st of p.steps) {
      if (st.state !== "pending") continue;
      const id = agentForStep(st).id;
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }
  return TEAM_ORDER.map((id) => {
    const pending = counts.get(id) ?? 0;
    const activity: AgentActivity =
      id === "en-corto" && waitingReply
        ? "escribiendo"
        : pending > 0
          ? "propone"
          : "en-espera";
    return { id, activity, pending };
  });
}

/** La frase debajo del equipo. */
export function teamStatusLine(team: readonly AgentState[]): string {
  if (team.some((a) => a.activity === "escribiendo"))
    return "En Corto está escribiendo…";
  const busy = team.filter((a) => a.activity === "propone");
  const total = busy.reduce((n, a) => n + a.pending, 0);
  if (total === 0)
    return "Tu equipo está listo. Toca para ver lo que ha hecho.";
  const names = busy.map((a) => agentById(a.id).name);
  const who =
    names.length === 1
      ? names[0]
      : `${names.slice(0, -1).join(", ")} y ${names[names.length - 1]}`;
  return `${who} ${names.length === 1 ? "propone" : "proponen"} ${total} ${total === 1 ? "cosa" : "cosas"} · por aprobar`;
}

export type HistoryStatus = "done" | "pending" | "rejected" | "failed" | "off";

export interface HistoryTask {
  key: string;
  agent: AgentId;
  text: string;
  /** Lo que dijo el servidor al ejecutar (si hubo). */
  result?: string;
  status: HistoryStatus;
  label: string;
}

export interface HistoryEntry {
  key: string;
  at: string;
  /** Plan (con sus pasos) o pago confirmado por El Banco. */
  kind: "plan" | "payment";
  title: string;
  planId?: string;
  chargeId?: string;
  tasks: HistoryTask[];
}

const PLAN_TITLE: Record<Plan["status"], string> = {
  pending: "Por aprobar",
  done: "Aprobado",
  rejected: "Rechazado",
  expired: "Venció",
};

const SOURCE: Record<Plan["source"], string> = {
  assistant: "de tu equipo",
  app: "tuyo, desde la app",
  patient: "pedido de un cliente",
};

function stepTask(plan: Plan, st: PlanStep): HistoryTask {
  const agent = agentForStep(st).id;
  const base = {
    key: `${plan.id}-${st.n}`,
    agent,
    text: plainText(st.summary),
  };
  const result = st.result ? plainText(st.result) : undefined;
  // Un paso que no se ejecutó toma el estado del plan (rechazado o vencido).
  if (st.state === "pending") {
    if (plan.status === "pending")
      return { ...base, status: "pending", label: "Por aprobar" };
    if (plan.status === "rejected")
      return { ...base, status: "rejected", label: "Rechazado" };
    return { ...base, status: "off", label: "No se hizo" };
  }
  const badge = stepBadge(st);
  const status: HistoryStatus =
    st.state === "failed"
      ? "failed"
      : st.state === "skipped" || badge.tone === "off"
        ? "off"
        : "done";
  return { ...base, result, status, label: badge.label };
}

/**
 * Todo lo que ha hecho el equipo, lo más reciente primero: cada plan con sus
 * pasos (cada uno con su agente) y cada pago confirmado por El Banco.
 */
export function teamHistory(
  plans: readonly Plan[],
  payments: readonly Payment[],
): HistoryEntry[] {
  const seen = new Set<string>();
  const entries: HistoryEntry[] = [];
  for (const p of plans) {
    if (seen.has(p.id)) continue;
    seen.add(p.id);
    entries.push({
      key: `plan-${p.id}`,
      at: p.createdAt,
      kind: "plan",
      title: `${PLAN_TITLE[p.status]} · ${SOURCE[p.source] ?? "Plan"}`,
      planId: p.id,
      tasks: p.steps.map((st) => stepTask(p, st)),
    });
  }
  for (const pay of payments) {
    const key = `pay-${pay.chargeId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    entries.push({
      key,
      at: pay.verifiedAt,
      kind: "payment",
      title: "¡Ya cayó!",
      chargeId: pay.chargeId,
      tasks: [
        {
          key,
          agent: "banco",
          text: `Confirmó con el banco el pago de ${pay.alias}: ${formatMoney(pay.amountMinor)}`,
          status: "done",
          label: "Confirmado",
        },
      ],
    });
  }
  return entries.sort((a, b) => b.at.localeCompare(a.at));
}

/** Cuántas tareas hizo cada agente (solo pasos hechos y pagos confirmados). */
export function doneByAgent(
  history: readonly HistoryEntry[],
): Partial<Record<AgentId, number>> {
  const out: Partial<Record<AgentId, number>> = {};
  for (const e of history)
    for (const t of e.tasks)
      if (t.status === "done") out[t.agent] = (out[t.agent] ?? 0) + 1;
  return out;
}
