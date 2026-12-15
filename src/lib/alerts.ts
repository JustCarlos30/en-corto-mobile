// Avisos del flujo de cita del paciente (`patient.alert`). El evento solo trae
// ids y el tipo; no hay un historial en el backend. Aquí vive la lógica pura de
// la lista de la sesión: qué dice cada tipo, cómo se acumula sin repetir y qué
// se puede reconstruir por REST (ver `pendingFromRest`).
import type { Charge, PatientAlertKind, Plan } from "../api/types";
import { alertKind } from "./notifications";

export interface AlertItem {
  /** Id del evento (o `push-…` si llegó solo por push). */
  id: string;
  kind: PatientAlertKind;
  chargeId: string;
  planId?: string;
  at: string;
  seen: boolean;
}

export const MAX_ALERTS = 50;
/** Un mismo aviso por SSE y por push no se cuenta dos veces dentro de esta ventana. */
const DUP_WINDOW_MS = 2 * 60_000;

export interface AlertText {
  title: string;
  /** Qué sigue para la operadora, en una línea. */
  hint: string;
  tone: "ok" | "wait" | "bad" | "off";
}

const TEXT: Record<PatientAlertKind, AlertText> = {
  payment_sent: {
    title: "Ya le llegó el cobro",
    hint: "Eligió cómo pagar. Falta que el banco confirme.",
    tone: "wait",
  },
  payment_failed: {
    title: "No se pudo cobrar",
    hint: "No se cobró nada. Revisa el cobro y vuelve a intentar.",
    tone: "bad",
  },
  payment_unknown: {
    title: "No sé si el cobro llegó",
    hint: "No lo repitas hasta revisarlo: podrías cobrar dos veces.",
    tone: "bad",
  },
  patient_message: {
    title: "Te escribió",
    hint: "Escribió algo que no atiendo. Contéstale tú.",
    tone: "wait",
  },
  move_requested: {
    title: "Quiere cambiar su cita",
    hint: "Revisa el cambio y apruébalo o recházalo.",
    tone: "wait",
  },
  move_released: {
    title: "El cambio de cita no se hizo",
    hint: "Venció o lo rechazaste. La cita sigue igual y ya se le dijo.",
    tone: "off",
  },
  patient_unreachable: {
    title: "No pude escribirle",
    hint: "No te ha escrito en las últimas 24 horas. Pídele que mande un mensaje al WhatsApp del negocio.",
    tone: "bad",
  },
  attendance_confirmed: {
    title: "Confirmó que viene",
    hint: "No hace falta hacer nada.",
    tone: "ok",
  },
};

/** El texto del aviso; con el alias, «No pude escribirle a {alias}». */
export function alertText(
  kind: PatientAlertKind,
  alias?: string | null,
): AlertText {
  const t = TEXT[kind];
  const name = alias?.trim();
  if (kind === "patient_unreachable" && name)
    return { ...t, title: `No pude escribirle a ${name}` };
  return t;
}

/** Avisos que piden que ella haga algo (se muestran primero). */
export function needsAction(kind: PatientAlertKind): boolean {
  return (
    kind === "move_requested" ||
    kind === "patient_message" ||
    kind === "payment_failed" ||
    kind === "payment_unknown" ||
    kind === "patient_unreachable"
  );
}

export interface RawAlert {
  id: string;
  at: string;
  chargeId: unknown;
  kind: unknown;
  planId?: unknown;
}

/**
 * Suma un aviso a la lista (más reciente primero). Ignora tipos que no
 * conocemos, ids repetidos y el mismo aviso que ya llegó por la otra vía
 * (SSE y push) hace poco. Devuelve la misma lista si no hay cambio.
 */
export function addAlert(
  feed: readonly AlertItem[],
  raw: RawAlert,
): readonly AlertItem[] {
  const kind = alertKind(raw.kind);
  if (!kind || typeof raw.chargeId !== "string" || !raw.chargeId) return feed;
  if (feed.some((a) => a.id === raw.id)) return feed;
  const at = Date.parse(raw.at);
  const twin = feed.some(
    (a) =>
      a.kind === kind &&
      a.chargeId === raw.chargeId &&
      Math.abs(Date.parse(a.at) - at) < DUP_WINDOW_MS,
  );
  if (twin) {
    // El push no trae id de evento: si ya hay uno igual, lo que falte (planId) se completa.
    return feed.map((a) =>
      a.kind === kind &&
      a.chargeId === raw.chargeId &&
      !a.planId &&
      typeof raw.planId === "string"
        ? { ...a, planId: raw.planId }
        : a,
    );
  }
  const item: AlertItem = {
    id: raw.id,
    kind,
    chargeId: raw.chargeId,
    ...(typeof raw.planId === "string" && raw.planId
      ? { planId: raw.planId }
      : {}),
    at: raw.at,
    seen: false,
  };
  return [item, ...feed].slice(0, MAX_ALERTS);
}

export function markAllSeen(feed: readonly AlertItem[]): readonly AlertItem[] {
  return feed.some((a) => !a.seen)
    ? feed.map((a) => (a.seen ? a : { ...a, seen: true }))
    : feed;
}

export function unreadCount(feed: readonly AlertItem[]): number {
  return feed.filter((a) => !a.seen).length;
}

export interface PendingFromRest {
  /** Pedidos de cambio de cita de pacientes que siguen por aprobar. */
  moveRequests: Plan[];
  /** Cobros que quedaron en `unknown`: no se sabe si llegaron a pey. */
  unknownCharges: Charge[];
}

/**
 * Lo que sí se puede reconstruir desde REST aunque no haya historial de
 * avisos: los planes pendientes de pacientes y los cobros en `unknown`.
 * Todo lo demás (mensajes, cobros enviados) solo existe como evento.
 */
export function pendingFromRest(
  plans: readonly Plan[],
  charges: readonly Charge[],
  now: number,
): PendingFromRest {
  return {
    moveRequests: plans.filter(
      (p) =>
        p.status === "pending" &&
        p.source === "patient" &&
        Date.parse(p.expiresAt) > now,
    ),
    unknownCharges: charges.filter(
      (c) => c.status === "unknown" && c.attendance === "scheduled",
    ),
  };
}
