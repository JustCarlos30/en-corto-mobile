// Acciones rápidas de la operadora. Todas arman pasos de texto para
// POST /plans (mismo formato que los del asistente): «Cobrar», «Recordar»,
// «Asistencia», «Mover» y «Mensaje». Aquí solo se arma ese texto; el backend lo
// valida (y su motivo se muestra tal cual), y nada se hace hasta que la
// operadora aprueba el plan.

import type { Charge } from "../api/types";
import { type DepositValues, depositLine } from "./deposit";
import { parsePesos } from "./format";

export type QuickKind =
  | "cobrar"
  | "recordar"
  | "reagendar"
  | "asistencia"
  | "mensaje";

// México no tiene horario de verano desde 2022: la hora del centro es UTC-6.
const MX_OFFSET_MS = -6 * 60 * 60 * 1000;
const MAX_STEP = 300;

/** Instante como ISO con zona de México: 2026-12-15T10:00:00-06:00. */
export function mxIso(ms: number): string {
  return `${new Date(ms + MX_OFFSET_MS).toISOString().slice(0, 19)}-06:00`;
}

/** «9», «930», «9:30» o «09.30» → "09:30", o null si no es una hora. */
export function parseClock(input: string): string | null {
  const t = input.trim().replace(".", ":");
  const m = /^(\d{1,2})(?::?(\d{2}))?$/.exec(t);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2] ?? "0");
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

/** Quita lo que rompería el formato de un paso (`|` y `;` separan campos). */
function clean(s: string): string {
  return s
    .replace(/[|;\n\r]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export interface ChargeForm {
  alias: string;
  amount: string;
  day: string;
  time: string;
  concept: string;
}

export type ChargeFormResult =
  | { ok: true; step: string }
  | { ok: false; errors: Partial<Record<keyof ChargeForm, string>> };

/**
 * Valida el formulario y arma «Cobrar alias | pesos | ISO | concepto», con
 * «| anticipo …» al final si la cuenta tiene uno (`deposit`, de GET /me).
 */
export function chargeStep(
  form: ChargeForm,
  deposit?: DepositValues,
): ChargeFormResult {
  const errors: Partial<Record<keyof ChargeForm, string>> = {};
  const alias = clean(form.alias);
  const concept = clean(form.concept) || "Consulta";
  const minor = parsePesos(form.amount);
  const clock = parseClock(form.time);
  if (!alias) errors.alias = "Escribe el nombre del paciente.";
  else if (alias.length > 80) errors.alias = "El nombre es muy largo.";
  if (minor === null || minor <= 0)
    errors.amount = "Escribe el monto en pesos, por ejemplo 650.";
  if (!clock) errors.time = "Escribe la hora, por ejemplo 10:30.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.day)) errors.day = "Elige el día.";
  if (concept.length > 40) errors.concept = "El concepto es muy largo (40).";
  if (Object.keys(errors).length > 0 || minor === null || !clock)
    return { ok: false, errors };
  const pesos =
    minor % 100 === 0 ? String(minor / 100) : (minor / 100).toFixed(2);
  const tail = deposit ? depositLine(deposit, minor) : "";
  const step = `Cobrar ${alias} | ${pesos} | ${form.day}T${clock}:00-06:00 | ${concept}${tail}`;
  if (step.length > MAX_STEP)
    return { ok: false, errors: { alias: "El paso quedó muy largo." } };
  return { ok: true, step };
}

export interface RemindOption {
  id: "1h" | "tarde" | "manana";
  label: string;
  at: string;
}

/** Cuándo mandar el recordatorio: siempre en el futuro. */
export function remindOptions(now: number): RemindOption[] {
  const out: RemindOption[] = [
    { id: "1h", label: "En 1 hora", at: mxIso(now + 3_600_000) },
  ];
  const today = mxIso(now).slice(0, 10);
  const evening = Date.parse(`${today}T18:00:00-06:00`);
  if (evening > now + 30 * 60_000)
    out.push({ id: "tarde", label: "Hoy a las 6 pm", at: mxIso(evening) });
  const tomorrow = Date.parse(`${today}T09:00:00-06:00`) + 86_400_000;
  out.push({ id: "manana", label: "Mañana a las 9:00", at: mxIso(tomorrow) });
  return out;
}

/** «Recordar <id del cobro> | <ISO>». */
export function remindStep(chargeId: string, at: string): string {
  return `Recordar ${clean(chargeId)} | ${at}`;
}

export type AttendanceValue = "attended" | "missed" | "cancelled";

export const ATTENDANCE_OPTIONS: { value: AttendanceValue; label: string }[] = [
  { value: "attended", label: "Asistió" },
  { value: "missed", label: "No asistió" },
  { value: "cancelled", label: "Canceló" },
];

const ATTENDANCE_WORD: Record<AttendanceValue, string> = {
  attended: "asistio",
  missed: "falto",
  cancelled: "cancelada",
};

/** «Asistencia <id del cobro> | asistio|falto|cancelada». */
export function attendanceStep(chargeId: string, v: AttendanceValue): string {
  return `Asistencia ${clean(chargeId)} | ${ATTENDANCE_WORD[v]}`;
}

/** Estados del cobro en los que el servidor deja mover la cita (D17). */
const MOVABLE: readonly Charge["status"][] = [
  "offered",
  "pending",
  "expired",
  "rejected",
  "verified",
];

/**
 * ¿Se puede mover esta cita por iniciativa de la operadora? Mismas reglas que
 * el servidor: sigue agendada (ni cancelada ni cerrada) y el cobro no es
 * borrador, ni se está enviando, ni quedó en estado incierto. El servidor
 * vuelve a revisar al proponer y al ejecutar.
 */
export function canMove(charge: Charge): boolean {
  return (
    charge.attendance === "scheduled" &&
    charge.status !== "cancelled" &&
    MOVABLE.includes(charge.status)
  );
}

export interface MoveForm {
  chargeId: string;
  day: string;
  time: string;
}

export type MoveFormResult =
  | { ok: true; step: string; at: string }
  | { ok: false; errors: Partial<Record<"chargeId" | "time" | "day", string>> };

/**
 * Valida el formulario y arma «Mover <id> | <ISO con zona>». `current` es la
 * fecha actual de la cita: no se puede mover a la misma hora, ni al pasado.
 */
export function moveStep(
  form: MoveForm,
  current: string,
  now: number,
): MoveFormResult {
  const errors: Partial<Record<"chargeId" | "time" | "day", string>> = {};
  const clock = parseClock(form.time);
  if (!form.chargeId) errors.chargeId = "Elige la cita que quieres mover.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.day)) errors.day = "Elige el día.";
  if (!clock) errors.time = "Escribe la hora, por ejemplo 10:30.";
  if (Object.keys(errors).length > 0 || !clock) return { ok: false, errors };
  const at = `${form.day}T${clock}:00-06:00`;
  const ms = Date.parse(at);
  if (Number.isNaN(ms)) return { ok: false, errors: { day: "Elige el día." } };
  if (ms <= now)
    return {
      ok: false,
      errors: { time: "Esa fecha ya pasó. Elige una futura." },
    };
  if (ms === Date.parse(current))
    return {
      ok: false,
      errors: { time: "La cita ya está en esa fecha y hora." },
    };
  return { ok: true, step: `Mover ${clean(form.chargeId)} | ${at}`, at };
}

export const MESSAGE_MAX = 250;

/** Una línea, antes de escribir: cuándo se puede mandar un mensaje. */
export const MESSAGE_RULE =
  "Solo puedes escribirle si él o ella te escribió en las últimas 24 horas. Si no, el servidor lo rechaza y te dice por qué.";

export interface MessageForm {
  phone: string;
  text: string;
}

export type MessageFormResult =
  | { ok: true; step: string }
  | { ok: false; errors: Partial<Record<"phone" | "text", string>> };

/** Valida y arma «Mensaje <10 dígitos> | <texto de hasta 250>». */
export function messageStep(form: MessageForm): MessageFormResult {
  const errors: Partial<Record<"phone" | "text", string>> = {};
  const text = clean(form.text);
  if (!/^\d{10}$/.test(form.phone))
    errors.phone = "No tengo el teléfono de este paciente.";
  if (!text) errors.text = "Escribe el mensaje.";
  else if (text.length > MESSAGE_MAX)
    errors.text = `Máximo ${MESSAGE_MAX} caracteres (llevas ${text.length}).`;
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, step: `Mensaje ${form.phone} | ${text}` };
}

/** Por qué no se le puede escribir a este paciente (o null si puede intentarse). */
export function messageBlocked(patient: {
  consent: boolean;
  phone: string;
}): string | null {
  if (!patient.consent)
    return "No dio su consentimiento: no se le puede escribir.";
  if (!/^\d{10}$/.test(patient.phone)) return "No tengo su teléfono completo.";
  return null;
}

const UNPAID: readonly Charge["status"][] = ["pending", "offered", "unknown"];
const REDO: readonly Charge["status"][] = ["expired", "rejected", "cancelled"];

/** Qué acciones tienen sentido para este cobro o cita. */
export function chargeActions(charge: Charge): QuickKind[] {
  const out: QuickKind[] = [];
  const open =
    charge.attendance === "scheduled" && charge.status !== "cancelled";
  if (UNPAID.includes(charge.status) && charge.attendance === "scheduled")
    out.push("recordar");
  if (open) out.push("asistencia");
  if (canMove(charge)) out.push("reagendar");
  if (REDO.includes(charge.status)) out.push("cobrar");
  if (charge.patient.id) out.push("mensaje");
  return out;
}

export const QUICK_LABEL: Record<QuickKind, string> = {
  cobrar: "Cobrar",
  recordar: "Mandar recordatorio",
  reagendar: "Reagendar",
  mensaje: "Mensaje al paciente",
  asistencia: "Marcar asistencia",
};
