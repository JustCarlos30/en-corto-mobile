// El equipo de En Corto, como lo presenta la landing. En el backend es UN solo
// asistente con herramientas distintas y pasos de plan distintos; el equipo es
// la forma de decir quién hace qué. Por eso la atribución sale solo de datos
// que la app ya tiene (el tipo de paso del plan, el tipo de evento) y nunca de
// una actividad inventada. Ningún agente es un modelo aparte, y El Banco ni
// siquiera es IA: solo cuenta lo que el banco confirma.
import type { AppEventType, PlanStep } from "../api/types";

export type AgentId =
  | "en-corto"
  | "agenda"
  | "quien"
  | "memoria"
  | "banco"
  | "recordatorio";

export interface Agent {
  id: AgentId;
  /** Nombre como aparece en la app (el de la landing). */
  name: string;
  /** Qué hace, en una línea. */
  does: string;
  /** Lo que nunca hace sin su aprobación (o nunca, en el caso del banco). */
  never: string;
  /** Falso solo para El Banco. */
  ai: boolean;
}

export const AGENTS: readonly Agent[] = [
  {
    id: "en-corto",
    name: "En Corto",
    does: "Habla contigo y arma el plan: qué cobrar, a quién y cuánto. Manda los cobros CoDi que apruebes.",
    never: "Cobrar sin tu «sí». Primero te enseña a quién y cuánto.",
    ai: true,
  },
  {
    id: "agenda",
    name: "La Agenda",
    does: "Lee tus citas del día. Si lo apruebas, crea o mueve citas.",
    never: "Crear o mover una cita sin tu «sí».",
    ai: true,
  },
  {
    id: "quien",
    name: "Quién es quién",
    does: "Busca de qué paciente hablas. Si tienes dos Luis, te pregunta cuál.",
    never: "Adivinar a quién cobrarle.",
    ai: true,
  },
  {
    id: "memoria",
    name: "Memoria",
    does: "Guarda lo que le pides recordar, como «el anticipo siempre es de $200».",
    never: "Guardar algo que tú no aprobaste.",
    ai: true,
  },
  {
    id: "banco",
    name: "El Banco",
    does: "Confirma los pagos con el banco. No es inteligencia artificial: solo cuenta lo que el banco confirma.",
    never: "Dar por pagado un cobro por una captura o un «ya pagué».",
    ai: false,
  },
  {
    id: "recordatorio",
    name: "El Recordatorio",
    does: "Le escribe solo a quien todavía no paga.",
    never: "Escribirle a quien no dio permiso ni a quien ya pagó.",
    ai: true,
  },
];

const BY_ID = new Map(AGENTS.map((a) => [a.id, a]));

export function agentById(id: AgentId): Agent {
  return BY_ID.get(id) as Agent;
}

/**
 * Qué agente propone cada tipo de paso. Es una tabla fija: el tipo de paso ya
 * dice qué herramienta del asistente lo armó.
 *
 * - `charge`, `chargeNew`: cobrar con CoDi es lo que la landing le atribuye a
 *   En Corto mismo (no hay un agente aparte para cobrar).
 * - `move`, `event`: La Agenda (leer, crear y mover citas).
 * - `attendance`: marcar cómo quedó una cita es un dato de la cita: La Agenda.
 * - `remind`: El Recordatorio.
 * - `remember`: Memoria.
 * - `patient`: dar de alta a un paciente es resolver quién es: Quién es quién.
 * - `message`: un texto libre a un paciente no es un recordatorio de pago y la
 *   landing no le da un rol aparte: lo dice En Corto.
 */
export const STEP_AGENT: Record<PlanStep["kind"], AgentId> = {
  charge: "en-corto",
  chargeNew: "en-corto",
  move: "agenda",
  event: "agenda",
  attendance: "agenda",
  remind: "recordatorio",
  remember: "memoria",
  patient: "quien",
  message: "en-corto",
};

export function agentForStep(step: Pick<PlanStep, "kind">): Agent {
  // Un tipo de paso nuevo del backend que no conocemos lo dice En Corto.
  return agentById(STEP_AGENT[step.kind] ?? "en-corto");
}

/** «Me falta para cobrar»: personas sin registro único o sin permiso. */
export function agentForMissing(): Agent {
  return agentById("quien");
}

/**
 * Qué agente firma un evento. Solo dos tienen una atribución cierta: el pago
 * confirmado lo dice El Banco y la respuesta del chat la dice En Corto. Los
 * demás eventos (avisos de pacientes, cambios de cobro…) no se atribuyen.
 */
export function agentForEvent(type: AppEventType): Agent | null {
  if (type === "payment.verified") return agentById("banco");
  if (type === "chat.message") return agentById("en-corto");
  return null;
}

/** Agentes que intervienen en un plan, sin repetir y en orden de aparición. */
export function planAgents(plan: {
  steps: readonly Pick<PlanStep, "kind">[];
  missing?: unknown[];
}): Agent[] {
  const seen = new Set<AgentId>();
  const out: Agent[] = [];
  const add = (a: Agent) => {
    if (!seen.has(a.id)) {
      seen.add(a.id);
      out.push(a);
    }
  };
  if (plan.missing?.length) add(agentForMissing());
  for (const s of plan.steps) add(agentForStep(s));
  return out;
}
