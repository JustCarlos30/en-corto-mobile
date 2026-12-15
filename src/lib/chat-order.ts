// El orden de la plática. La lista del chat va invertida (lo más reciente
// abajo), así que aquí se ordena lo más reciente PRIMERO.
//
// Por qué no basta comparar `at` como texto: el servidor y el teléfono no
// siempre escriben la hora igual («…:05Z» contra «…:05.120Z» o «-06:00»), y
// como texto «.» va antes que «Z»: un mensaje posterior podía quedar antes. Y
// cuando dos mensajes caen en el mismo instante (su mensaje y la respuesta
// rápida, o el eco del servidor y el mensaje que se pintó al enviar), el
// orden quedaba a la suerte del orden en que llegaron las páginas. Aquí se
// compara el instante real y, si empata, va primero lo de ella y luego la
// respuesta del equipo.
import type { ChatMessage } from "../api/types";

/** Mensaje en pantalla: el del servidor, o el que se pintó al enviar. */
export type ShownMessage = ChatMessage & {
  /** Solo en los que se pintaron al enviar: el clientId con el que se mandó. */
  clientId?: string;
  /** Lo que se pintó al enviar y no llegó al servidor (sin red, error). */
  sendFailed?: boolean;
};

const LOCAL = "local:";

/** El id del mensaje que se pinta al enviar, antes de que conteste el servidor. */
export function localId(clientId: string): string {
  return `${LOCAL}${clientId}`;
}

export function isLocal(m: Pick<ChatMessage, "id">): boolean {
  return m.id.startsWith(LOCAL);
}

function time(at: string): number {
  const t = Date.parse(at);
  return Number.isNaN(t) ? 0 : t;
}

/** Más reciente primero; en empate, la respuesta del equipo va después de ella. */
export function newestFirst(a: ChatMessage, b: ChatMessage): number {
  const d = time(b.at) - time(a.at);
  if (d !== 0) return d;
  if (a.role !== b.role) return a.role === "asistente" ? -1 : 1;
  // Mismo instante y mismo lado: el que se pintó al enviar es el más nuevo
  // (todavía no tiene eco); entre ids del servidor, el número más alto.
  if (isLocal(a) !== isLocal(b)) return isLocal(a) ? -1 : 1;
  return b.id.localeCompare(a.id, undefined, { numeric: true });
}

/**
 * Junta lo que ya se ve con lo que llegó, sin repetir, más reciente primero.
 * `echoes` dice qué mensaje del servidor corresponde a cuál pintado al enviar
 * (clientId → id del servidor): ese pintado se quita para no verlo dos veces.
 */
export function mergeMessages(
  shown: readonly ShownMessage[],
  incoming: readonly ShownMessage[],
  echoes: ReadonlyMap<string, string> = new Map(),
): ShownMessage[] {
  const byId = new Map<string, ShownMessage>();
  for (const m of [...shown, ...incoming])
    byId.set(m.id, { ...byId.get(m.id), ...m });
  for (const [cid, serverId] of echoes)
    if (byId.has(serverId)) byId.delete(localId(cid));
  return [...byId.values()].sort(newestFirst);
}

/**
 * ¿El equipo le debe respuesta? Su último mensaje (el más reciente de la
 * plática) es de ella, llegó al servidor y no falló.
 */
export function awaitingReply(messages: readonly ShownMessage[]): boolean {
  const last = messages[0];
  if (last?.role !== "operadora") return false;
  return !last.sendFailed && last.status !== "failed";
}

/** La respuesta del equipo que vino justo después de este mensaje de ella (si hay). */
export function replyTo(
  messages: readonly ShownMessage[],
  id: string,
): ShownMessage | null {
  const i = messages.findIndex((m) => m.id === id);
  if (i <= 0) return null;
  const next = messages[i - 1];
  return next && next.role === "asistente" ? next : null;
}
