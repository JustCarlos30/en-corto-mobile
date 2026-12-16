// Formato para mostrar. Sin reglas de negocio: solo convierte lo que da la API.
import type { PaymentStatus } from "../api/types";

/** Centavos → "$6,050" o "$550.50". */
export function formatMoney(minor: number): string {
  const sign = minor < 0 ? "-" : "";
  const abs = Math.abs(Math.round(minor));
  const pesos = Math.floor(abs / 100);
  const cents = abs % 100;
  const grouped = String(pesos).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${sign}$${grouped}${cents ? `.${String(cents).padStart(2, "0")}` : ""}`;
}

/** "550" o "550.50" (pesos escritos por la operadora) → centavos, o null. */
export function parsePesos(input: string): number | null {
  const clean = input.replace(/[$,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const [whole = "0", frac = ""] = clean.split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
}

/** Centavos → texto editable ("550" o "550.50"). */
export function pesosInput(minor: number): string {
  return minor % 100 === 0 ? String(minor / 100) : (minor / 100).toFixed(2);
}

// México no tiene horario de verano desde 2022: la hora del centro es UTC-6.
const MX_OFFSET_MS = -6 * 60 * 60 * 1000;

function mx(date: Date): Date {
  return new Date(date.getTime() + MX_OFFSET_MS);
}

/** Día en México como AAAA-MM-DD (hoy, o `addDays` antes/después). */
export function mxDay(now: Date = new Date(), addDays = 0): string {
  const d = mx(new Date(now.getTime() + addDays * 86_400_000));
  return d.toISOString().slice(0, 10);
}

export function formatTime(iso: string): string {
  return mx(new Date(iso)).toISOString().slice(11, 16);
}

const MONTHS = [
  "ene",
  "feb",
  "mar",
  "abr",
  "may",
  "jun",
  "jul",
  "ago",
  "sep",
  "oct",
  "nov",
  "dic",
];

export function formatDay(iso: string): string {
  const d = mx(new Date(iso));
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

export function formatDateTime(iso: string): string {
  return `${formatDay(iso)} · ${formatTime(iso)}`;
}

/** 10 dígitos → "55 1234 5678". */
export function formatPhone(phone: string): string {
  return phone.length === 10
    ? `${phone.slice(0, 2)} ${phone.slice(2, 6)} ${phone.slice(6)}`
    : phone;
}

export function maskedPhone(last4: string): string {
  return `•••• ${last4}`;
}

/** Lo que escribe la gente (+52, espacios, guiones) → 10 dígitos o null. */
export function normalizePhone(input: string): string | null {
  let digits = input.replace(/\D/g, "");
  if (digits.length === 13 && digits.startsWith("521"))
    digits = digits.slice(3);
  if (digits.length === 12 && digits.startsWith("52")) digits = digits.slice(2);
  return /^\d{10}$/.test(digits) ? digits : null;
}

export type Tone = "ok" | "wait" | "off" | "bad";

const STATUS: Record<PaymentStatus, { label: string; tone: Tone }> = {
  verified: { label: "¡Ya cayó!", tone: "ok" },
  pending: { label: "Esperando al banco", tone: "wait" },
  offered: { label: "Ofrecido", tone: "wait" },
  sending: { label: "Enviando", tone: "wait" },
  draft: { label: "Sin cobrar", tone: "off" },
  unknown: { label: "Confirmando", tone: "wait" },
  expired: { label: "Vencido", tone: "bad" },
  rejected: { label: "Rechazado", tone: "bad" },
  cancelled: { label: "Cancelado", tone: "off" },
};

/** Solo `verified` (confirmado por el banco) se muestra como «¡Ya cayó!». */
export function statusInfo(
  status: PaymentStatus,
  /** Se aprobó sin CLABE activa: al cliente solo se le pidió confirmar. */
  attendanceOnly?: boolean,
): {
  label: string;
  tone: Tone;
} {
  if (attendanceOnly && status === "offered")
    return { label: "Solo asistencia", tone: "off" };
  return STATUS[status];
}

export function relativeAgo(iso: string, now: Date = new Date()): string {
  const s = Math.max(
    0,
    Math.round((now.getTime() - new Date(iso).getTime()) / 1000),
  );
  if (s < 60) return "hace un momento";
  const m = Math.round(s / 60);
  if (m < 60) return `hace ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `hace ${h} h`;
  return formatDay(iso);
}
