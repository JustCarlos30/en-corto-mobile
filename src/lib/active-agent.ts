// Quién del equipo se ve al centro arriba del chat. Sale solo de datos que la
// app ya tiene: si se espera una respuesta, los pasos por aprobar (cada uno con
// su agente, lib/agents.ts) y si el banco acaba de confirmar un pago. Nada se
// inventa: sin nada de eso se ve En Corto, en espera.
import type { Plan } from "../api/types";
import { type AgentId, agentById, agentForStep } from "./agents";
import { TEAM_ORDER } from "./team";

export type ActiveReason = "escribiendo" | "propone" | "cobro" | "listo";

export interface ActiveAgent {
  id: AgentId;
  reason: ActiveReason;
  /** Pasos por aprobar de este agente (solo en «propone»). */
  pending: number;
}

export interface ActiveInput {
  pendingPlans: readonly Plan[];
  /** Ella mandó un mensaje y el equipo no ha contestado. */
  waiting: boolean;
  /** El banco confirmó un pago hace poco (evento `payment.verified`). */
  justPaid: boolean;
}

/** Cuántos pasos por aprobar tiene cada agente. */
export function pendingByAgent(plans: readonly Plan[]): Map<AgentId, number> {
  const counts = new Map<AgentId, number>();
  for (const p of plans) {
    if (p.status !== "pending") continue;
    for (const st of p.steps) {
      if (st.state !== "pending") continue;
      const id = agentForStep(st).id;
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }
  return counts;
}

/**
 * Los agentes que tienen algo, en el orden en que se muestran al centro. El
 * primero es el que se ve; si hay varios, se turnan. Nunca está vacío.
 */
export function activeAgents(input: ActiveInput): ActiveAgent[] {
  const out: ActiveAgent[] = [];
  if (input.waiting)
    out.push({ id: "en-corto", reason: "escribiendo", pending: 0 });
  if (input.justPaid) out.push({ id: "banco", reason: "cobro", pending: 0 });
  const counts = pendingByAgent(input.pendingPlans);
  for (const id of TEAM_ORDER) {
    const n = counts.get(id) ?? 0;
    if (n > 0) out.push({ id, reason: "propone", pending: n });
  }
  if (out.length === 0)
    out.push({ id: "en-corto", reason: "listo", pending: 0 });
  return out;
}

/** Mientras escribe, no se turnan: se queda quien escribe. */
export function shouldRotate(list: readonly ActiveAgent[]): boolean {
  return list.length > 1 && list[0]?.reason !== "escribiendo";
}

const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

// Lo por aprobar todavía no pasó: se dice en propuesta, nunca en pasado.
const PROPOSES: Record<AgentId, (n: number) => string> = {
  "en-corto": (n) =>
    `En Corto propone ${plural(n, "cobro o mensaje", "cobros o mensajes")}`,
  agenda: (n) =>
    `La Agenda propone ${plural(n, "cambio", "cambios")} en tu agenda`,
  recordatorio: (n) =>
    `El Recordatorio propone ${plural(n, "recordatorio", "recordatorios")}`,
  memoria: (n) => `Memoria propone guardar ${plural(n, "dato", "datos")}`,
  quien: (n) =>
    `Quién es quién propone registrar ${plural(n, "persona", "personas")}`,
  banco: (n) => `El Banco propone ${plural(n, "cosa", "cosas")}`,
};

/** La línea, en su voz, debajo del agente al centro. */
export function agentVoice(a: ActiveAgent): string {
  switch (a.reason) {
    case "escribiendo":
      return `${agentById(a.id).name} está escribiendo…`;
    case "cobro":
      return "El Banco confirmó un pago: ¡Ya cayó!";
    case "propone":
      return PROPOSES[a.id](a.pending);
    default:
      return "Tu equipo está listo";
  }
}

/** «+2»: cuántos más tienen algo además del que se ve. */
export function othersHint(list: readonly ActiveAgent[]): string | null {
  const busy = list.filter((a) => a.reason !== "listo");
  return busy.length > 1 ? `+${busy.length - 1}` : null;
}
