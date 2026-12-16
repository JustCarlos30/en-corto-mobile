// Cómo se pinta cada mensaje del equipo en el chat. Lógica pura: quién lo
// firma y si es plática (burbuja) o un hecho (bloque: una cita que quedó en
// el calendario, una cita sin confirmar, un pago que cayó). El mensaje
// guardado no cambia; aquí solo se decide cómo se ve.
import type { ChatMessage } from "../api/types";
import type { AgentId } from "./agents";
import { plainText } from "./plans";

type Message = Pick<ChatMessage, "role" | "text"> & {
  agent?: string;
  planId?: string;
};

/** Los roles como los manda el servidor (D38) → los de la app. */
const SERVER_AGENT: Record<string, AgentId> = {
  encorto: "en-corto",
  agenda: "agenda",
  quien: "quien",
  memoria: "memoria",
  banco: "banco",
  recordatorio: "recordatorio",
};

const PAID = /^¡Ya cayó!/;
const CALENDAR = /^\u{1F4C5}/u; // 📅
const CLOCK = /^⏰/u; // ⏰

/**
 * Quién firma un mensaje. Si el servidor lo dice (`agent`), ese rol; si no
 * (o es un rol que esta app no conoce), la regla de siempre: «¡Ya cayó!» es
 * de El Banco y lo demás de En Corto. Lo que escribe ella no lo firma nadie.
 */
export function chatSpeaker(m: Message): AgentId | null {
  if (m.role !== "asistente") return null;
  const known = m.agent ? SERVER_AGENT[m.agent] : undefined;
  if (known) return known;
  return PAID.test(m.text.trimStart()) ? "banco" : "en-corto";
}

export interface ChatEvent {
  agent: AgentId;
  /** El hecho, sin el emoji de WhatsApp ni el nombre del rol repetido. */
  text: string;
}

const ROLE_PREFIX = /^(?:La Agenda|El Recordatorio|El Banco):\s*/;

/** El emoji con que el servidor abre el aviso (⏰ no lo quita `plainText`). */
const LEAD_EMOJI = /^[\u23F0\u{1F4C5}]\uFE0F?\s*/u;

function eventText(text: string): string {
  const clean = plainText(text.trimStart().replace(LEAD_EMOJI, "")).replace(
    ROLE_PREFIX,
    "",
  );
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

/**
 * ¿El mensaje es un hecho del equipo y no plática? Lo es si lo firma La
 * Agenda o El Recordatorio, si es un «¡Ya cayó!», o (mensajes viejos, sin
 * `agent`) si empieza con 📅 o ⏰. Una propuesta con su tarjeta sigue siendo
 * burbuja: el bloque ahí es la tarjeta.
 */
export function chatEvent(m: Message): ChatEvent | null {
  if (m.role !== "asistente" || m.planId) return null;
  const head = m.text.trimStart();
  const speaker = chatSpeaker(m);
  const agent: AgentId | null =
    speaker === "agenda" || speaker === "recordatorio" || speaker === "banco"
      ? speaker
      : m.agent && SERVER_AGENT[m.agent]
        ? null
        : CALENDAR.test(head)
          ? "agenda"
          : CLOCK.test(head)
            ? "recordatorio"
            : null;
  if (!agent) return null;
  const text = eventText(m.text);
  return text ? { agent, text } : null;
}

type Step = { state: string; result?: string };

/**
 * El texto de cuando se ejecutó un paso («Le mandé a Ana su cita… te aviso
 * cuando caiga»). El estado vigente ya lo dice la etapa, así que va plegado;
 * un aviso («⚠️ …» o un paso que falló) se queda a la vista.
 */
export function stepDetail(step: Step): { text: string; open: boolean } | null {
  const raw = step.result;
  if (!raw || /^Programado para/.test(raw)) return null;
  const text = plainText(raw);
  if (!text) return null;
  const warning = step.state === "failed" || raw.trimStart().startsWith("⚠️");
  return { text, open: warning };
}
