// Reglas de los pasos `Mover` y `Mensaje` con los mismos motivos que el
// servidor (openapi.yaml → POST /plans y DECISIONS D17). Cada función devuelve
// el motivo sin el prefijo «Paso N: » o null si se cumple la regla.
import type { Charge } from "../types";

/** ISO con zona: sin zona el servidor no sabe qué hora es en México. */
export const ISO_WITH_OFFSET =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/;

export function moveProblem(
  charge: Charge | undefined,
  at: number,
  now: number,
): string | null {
  if (at <= now) return "la nueva fecha de la cita ya pasó.";
  if (!charge) return "esa cita no existe o no es tuya.";
  if (charge.status === "cancelled" || charge.attendance === "cancelled")
    return "esa cita está cancelada.";
  if (charge.attendance !== "scheduled")
    return "esa cita ya se cerró (se registró si asistió o faltó); no se puede mover.";
  if (charge.status === "draft")
    return "esa cita todavía es un borrador sin aprobar; no se puede mover.";
  if (charge.status === "sending")
    return "el cobro CoDi de esa cita se está enviando a pey en este momento; espera unos minutos para moverla.";
  if (charge.status === "unknown")
    return "no se sabe si el cobro CoDi de esa cita llegó a pey; revísalo antes de moverla para no cobrar dos veces.";
  if (Date.parse(charge.appointmentAt) === at)
    return "esa cita ya está en esa fecha y hora.";
  return null;
}

export const WINDOW_MS = 24 * 3_600_000;
export const MESSAGES_PER_PLAN = 3;
export const MESSAGE_MAX = 250;

export interface MessageTarget {
  alias: string;
  consent: boolean;
  /** Última vez que el paciente le escribió al consultorio (ms), si alguna. */
  lastInboundAt?: number;
}

export function windowOpen(lastInboundAt: number | undefined, now: number) {
  return lastInboundAt !== undefined && now - lastInboundAt <= WINDOW_MS;
}

export function messageProblem(
  target: MessageTarget | undefined,
  now: number,
  enabled = true,
): string | null {
  if (!enabled)
    return "los mensajes a pacientes no están activados en este consultorio.";
  if (!target) return "no encuentro a ese paciente en tu consultorio.";
  if (!target.consent)
    return `*${target.alias}* no dio su consentimiento para recibir mensajes.`;
  if (!windowOpen(target.lastInboundAt, now))
    return `la ventana de 24 h de WhatsApp con *${target.alias}* está cerrada: no ha escrito en las últimas 24 h y fuera de esa ventana no se pueden mandar mensajes libres.`;
  return null;
}
