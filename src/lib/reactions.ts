// Reacciones en el chat. La API todavía no guarda reacciones: las de ella se
// guardan solo en este teléfono (por id de mensaje), y las del equipo no se
// guardan en ningún lado: se derivan de lo que pasó después de su mensaje (la
// respuesta trajo una propuesta, o esa propuesta ya se hizo).
import type { Plan } from "../api/types";
import type { AgentId } from "./agents";
import { agentForStep } from "./agents";
import { replyTo, type ShownMessage } from "./chat-order";

export const REACTIONS = ["👍", "❤️", "🙏", "😂", "✅"] as const;
export type Reaction = (typeof REACTIONS)[number];

/** Cada reacción se dibuja con un ícono propio (ui/Icon), no con el emoji. */
export const REACTION_ICON = {
  "👍": { icon: "pulgar", label: "Me gusta" },
  "❤️": { icon: "corazon", label: "Me encanta" },
  "🙏": { icon: "gracias", label: "Gracias" },
  "😂": { icon: "risa", label: "Me dio risa" },
  "✅": { icon: "hecho", label: "Hecho" },
} as const satisfies Record<Reaction, { icon: string; label: string }>;

export const REACTIONS_KEY = "en-corto.reacciones";
/** Cuántas se guardan como máximo (las más viejas se olvidan; el llavero del teléfono guarda poco). */
export const REACTIONS_MAX = 60;

export type ReactionMap = Readonly<Record<string, Reaction>>;

/** Pone, cambia o quita (si toca la misma) la reacción de un mensaje. */
export function toggleReaction(
  map: ReactionMap,
  id: string,
  r: Reaction,
): ReactionMap {
  const next: Record<string, Reaction> = { ...map };
  if (next[id] === r) delete next[id];
  else {
    delete next[id];
    next[id] = r;
  }
  const keys = Object.keys(next);
  for (const k of keys.slice(0, Math.max(0, keys.length - REACTIONS_MAX)))
    delete next[k];
  return next;
}

/** Lee lo guardado; cualquier cosa rara se ignora. */
export function parseReactions(raw: string | null): ReactionMap {
  if (!raw) return {};
  try {
    const o = JSON.parse(raw) as unknown;
    if (!o || typeof o !== "object" || Array.isArray(o)) return {};
    const out: Record<string, Reaction> = {};
    for (const [k, v] of Object.entries(o as Record<string, unknown>))
      if ((REACTIONS as readonly unknown[]).includes(v)) out[k] = v as Reaction;
    return out;
  } catch {
    return {};
  }
}

/** El agente de un plan: el que tiene más pasos (en empate, el del primero). */
export function planAgent(plan: Pick<Plan, "steps">): AgentId {
  const counts = new Map<AgentId, number>();
  let best: AgentId = "en-corto";
  let max = 0;
  for (const st of plan.steps) {
    const id = agentForStep(st).id;
    const n = (counts.get(id) ?? 0) + 1;
    counts.set(id, n);
    if (n > max) {
      max = n;
      best = id;
    }
  }
  return best;
}

export interface TeamReaction {
  emoji: "👍" | "✅";
  agent: AgentId;
  /** Para el lector de pantalla. */
  label: string;
}

/**
 * La reacción del equipo a un mensaje de ella: 👍 si lo entendió y lo volvió
 * propuesta, ✅ si esa propuesta ya se hizo. La da el agente del plan (En
 * Corto si todavía no se conoce el plan). Sin propuesta, no hay reacción.
 */
export function teamReaction(
  messages: readonly ShownMessage[],
  id: string,
  plans: ReadonlyMap<string, Pick<Plan, "status" | "steps">>,
): TeamReaction | null {
  const mine = messages.find((m) => m.id === id);
  if (mine?.role !== "operadora") return null;
  const reply = replyTo(messages, id);
  if (!reply?.planId) return null;
  const plan = plans.get(reply.planId);
  const agent = plan ? planAgent(plan) : "en-corto";
  const done = plan?.status === "done";
  return {
    emoji: done ? "✅" : "👍",
    agent,
    label: done ? "Tu equipo ya lo hizo" : "Tu equipo lo entendió y lo propone",
  };
}
