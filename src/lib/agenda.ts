// Cuentas y navegación de días de la agenda. Sin reglas de negocio: el estado
// de cada cobro lo dice la API; aquí solo se cuenta y se calculan fechas.
import type { Charge } from "../api/types";

export interface DaySummary {
  paid: number;
  total: number;
  confirmedMinor: number;
}

/** «Van X de Y». Solo `verified` cuenta como pagado: lo dice el banco, no la app. */
export function daySummary(items: readonly Charge[]): DaySummary {
  const counted = items.filter((c) => c.status !== "cancelled");
  const paid = counted.filter((c) => c.status === "verified");
  return {
    paid: paid.length,
    total: counted.length,
    confirmedMinor: paid.reduce((sum, c) => sum + c.amountMinor, 0),
  };
}

/** Qué dice la tarjeta del día; sin cobros no hay «Van 0 de 0». */
export function summaryText(
  sum: DaySummary,
  money: string,
): { big: string; money: string | null; note: string; label: string } {
  if (sum.total === 0)
    return {
      big: "Sin cobros todavía",
      money: null,
      note: "Cuando cobres una cita, aquí verás lo que el banco confirma.",
      label: "Sin cobros todavía en este día.",
    };
  return {
    big: `Van ${sum.paid} de ${sum.total}`,
    money: `${money} confirmado`,
    note: "Solo cuenta lo que el banco ya confirmó.",
    label: `Van ${sum.paid} de ${sum.total}. ${money} confirmado por el banco.`,
  };
}

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** AAAA-MM-DD ± `delta` días (aritmética de calendario, sin husos). */
export function shiftDay(day: string, delta: number): string {
  const m = DAY.exec(day);
  if (!m) return day;
  const t = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + delta);
  return new Date(t).toISOString().slice(0, 10);
}

const LONG_DAYS = [
  "domingo",
  "lunes",
  "martes",
  "miércoles",
  "jueves",
  "viernes",
  "sábado",
];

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

function parts(day: string): { weekday: string; d: number; month: string } {
  const m = DAY.exec(day);
  if (!m) return { weekday: "", d: 0, month: "" };
  const date = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return {
    weekday: LONG_DAYS[date.getUTCDay()] ?? "",
    d: date.getUTCDate(),
    month: MONTHS[date.getUTCMonth()] ?? "",
  };
}

/** «lunes 14 dic». */
export function dayLabel(day: string): string {
  const p = parts(day);
  return `${p.weekday} ${p.d} ${p.month}`.trim();
}

/** Título de la pantalla: «Hoy», «Ayer», «Mañana» o el día de la semana. */
export function dayTitle(day: string, today: string): string {
  if (day === today) return "Hoy";
  if (day === shiftDay(today, -1)) return "Ayer";
  if (day === shiftDay(today, 1)) return "Mañana";
  const w = parts(day).weekday;
  return w ? w.charAt(0).toUpperCase() + w.slice(1) : day;
}
