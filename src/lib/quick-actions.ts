// Acciones rápidas de la operadora. El contrato solo deja dos caminos:
//
// - POST /plans con pasos de texto (mismo formato que los del asistente):
//   «Cobrar», «Recordar» y «Asistencia». Aquí solo se arma ese texto; el
//   backend lo valida, y nada se hace hasta que la operadora aprueba el plan.
// - Mandar un mensaje al asistente: «Reagendar» no tiene paso estructurado
//   (`move` solo lo propone el asistente), así que se deja un mensaje
//   prellenado y editable que la operadora confirma.
import type { Charge } from "../api/types";
import { formatDay, formatTime, parsePesos } from "./format";

export type QuickKind = "cobrar" | "recordar" | "reagendar" | "asistencia";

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

/** Valida el formulario y arma «Cobrar alias | pesos | ISO | concepto». */
export function chargeStep(form: ChargeForm): ChargeFormResult {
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
  const step = `Cobrar ${alias} | ${pesos} | ${form.day}T${clock}:00-06:00 | ${concept}`;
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

/** Mensaje editable para pedirle al asistente que mueva una cita. */
export function rescheduleDraft(charge: Charge): string {
  return `Reagenda la cita de ${charge.patient.alias} (${formatDay(charge.appointmentAt)} ${formatTime(charge.appointmentAt)}) para `;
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
  if (open) out.push("asistencia", "reagendar");
  if (REDO.includes(charge.status)) out.push("cobrar");
  return out;
}

export const QUICK_LABEL: Record<QuickKind, string> = {
  cobrar: "Cobrar",
  recordar: "Mandar recordatorio",
  reagendar: "Reagendar",
  asistencia: "Marcar asistencia",
};
