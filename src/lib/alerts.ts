// Avisos del flujo de cita del paciente (`patient.alert`). El evento solo trae
// ids y el tipo; no hay un historial en el backend. Aquí vive la lógica pura de
// la lista de la sesión: qué dice cada tipo, cómo se acumula sin repetir y qué
// se puede reconstruir por REST (ver `pendingFromRest`).
import type { Charge, PatientAlertKind, Plan } from "../api/types";
import { canCancel } from "./cancel-charge";
import { formatTime } from "./format";

export interface AlertItem {
  /** Id del evento (o `push-…` si llegó solo por push). */
  id: string;
  /** Un tipo que esta versión no conoce también se guarda: se pinta neutral. */
  kind: PatientAlertKind | (string & {});
  chargeId: string;
  planId?: string;
  at: string;
  seen: boolean;
  /** Solo `appointment_unconfirmed`: quién es y la hora de su cita. */
  alias?: string;
  appointmentAt?: string;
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

/** Lo que se dice de un tipo de aviso que esta versión de la app no conoce. */
const FALLBACK: AlertText = {
  title: "Aviso nuevo",
  hint: "Hay una novedad con este cobro. Ábrelo para verla.",
  tone: "off",
};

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
    title: "Confirmando con el banco",
    hint: "Si tu cliente paga, te aviso. Si no, vence solo en unos minutos; no lo repitas mientras tanto.",
    tone: "wait",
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
    hint: "El mensaje no le llegó. Revisa su WhatsApp y, si hace falta, escríbele tú.",
    tone: "bad",
  },
  payment_unanswered: {
    title: "Cobro sin pagar",
    hint: "El cobro CoDi de un cliente venció sin pagarse. Decide si recordarle, cancelarlo o dejarlo así.",
    tone: "wait",
  },
  appointment_unconfirmed: {
    title: "Cita sin confirmar",
    hint: "Tu cliente no ha confirmado su cita.",
    tone: "wait",
  },
  attendance_confirmed: {
    title: "Confirmó que viene",
    hint: "No hace falta hacer nada.",
    tone: "ok",
  },
};

function formatHour(iso: string): string | null {
  return Number.isNaN(Date.parse(iso)) ? null : formatTime(iso);
}

/** El texto del aviso; con el alias, «No pude escribirle a {alias}». */
export function alertText(
  kind: PatientAlertKind | (string & {}),
  alias?: string | null,
  /** La palabra del giro («paciente», «alumno»…); sin giro, «cliente». */
  client = "cliente",
  /** La hora de la cita (ISO), para `appointment_unconfirmed`. */
  appointmentAt?: string | null,
): AlertText {
  const t = (TEXT as Record<string, AlertText | undefined>)[kind] ?? FALLBACK;
  const name = alias?.trim();
  if (kind === "payment_unanswered")
    return { ...t, hint: t.hint.replace("de un cliente", `de un ${client}`) };
  if (kind === "appointment_unconfirmed") {
    const hour = appointmentAt && formatHour(appointmentAt);
    return {
      ...t,
      hint: `${name || `Tu ${client}`} no ha confirmado ${hour ? `su cita de las ${hour}` : "su cita"}.`,
    };
  }
  if (kind === "patient_unreachable" && name)
    return { ...t, title: `No pude escribirle a ${name}` };
  return t;
}

/** Avisos que piden que ella haga algo (se muestran primero). */
export function needsAction(kind: PatientAlertKind | (string & {})): boolean {
  return (
    kind === "payment_unanswered" ||
    kind === "appointment_unconfirmed" ||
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
  alias?: unknown;
  appointmentAt?: unknown;
}

/**
 * Suma un aviso a la lista (más reciente primero). Un tipo que no conocemos
 * se guarda y se pinta neutral; se ignoran avisos sin tipo o sin cobro, ids repetidos y el mismo aviso que ya llegó por la otra vía
 * (SSE y push) hace poco. Devuelve la misma lista si no hay cambio.
 */
export function addAlert(
  feed: readonly AlertItem[],
  raw: RawAlert,
): readonly AlertItem[] {
  const kind = typeof raw.kind === "string" && raw.kind ? raw.kind : undefined;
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
    ...(typeof raw.alias === "string" && raw.alias.trim()
      ? { alias: raw.alias.trim() }
      : {}),
    ...(typeof raw.appointmentAt === "string" && raw.appointmentAt
      ? { appointmentAt: raw.appointmentAt }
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

export interface UnansweredActions {
  /** Texto para dejar en el chat: «Recuérdale a Ana su pago». */
  remindDraft: string | null;
  /** ¿Se ofrece «Cancelar cobro»? */
  cancel: boolean;
}

/**
 * Qué se le ofrece ante un `payment_unanswered`: recordarle (deja un borrador
 * en el chat, no manda nada) o cancelarlo. Nada si el cobro ya no está sin pagar.
 */
export function unansweredActions(
  charge: Pick<Charge, "status" | "patient"> | undefined,
): UnansweredActions {
  if (!charge || !canCancel(charge))
    return { remindDraft: null, cancel: false };
  const name = charge.patient.alias.trim();
  return {
    remindDraft: name ? `Recuérdale a ${name} su pago` : null,
    cancel: true,
  };
}

/** Lo que se deja en el chat ante un `appointment_unconfirmed`; el servidor entiende estas frases tal cual. */
export const UNCONFIRMED_DRAFTS = {
  remind: "recuérdale",
  release: "libera el espacio",
  keep: "déjala así",
} as const;
