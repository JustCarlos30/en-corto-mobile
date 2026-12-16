// Dónde va la cuenta, leído solo de lo que la API da de verdad. Lo usan las
// sugerencias del chat (lib/chat-shortcuts.ts) y «Primeros pasos»
// (lib/first-steps.ts). Cada señal es `null` mientras se carga o si la última
// lectura falló: así nada dice «no tienes clientes» sin saberlo.
//
// De dónde sale cada una:
// - clientes: GET /patients?limit=1 (basta saber si hay al menos uno);
// - cobros: GET /charges?limit=50 (los más recientes);
// - hoy: GET /agenda?day=<hoy en México>;
// - calendario: GET /connections (google-calendar `active`);
// - banco: GET /me → bank.status (sin `bank`: operadora fija, nada que hacer);
// - canal: GET /me → clientChannel (ausente o `template`: sin paso de WhatsApp).
import type {
  BankStatus,
  Charge,
  ClientChannel,
  Connection,
  Patient,
} from "../api/types";

/** Lo mínimo de un useApi: datos, error y si sigue la primera carga. */
export interface Loaded<T> {
  data: T | undefined;
  error: string | null;
  loading: boolean;
}

/** Solo un valor leído bien cuenta; cargando o con error, no se sabe. */
export function known<T>(s: Loaded<T>): T | null {
  if (s.loading || s.error != null || s.data === undefined) return null;
  return s.data;
}

export interface ClientsInfo {
  /** 0 = ninguno; 1 = al menos uno (la página es de un elemento). */
  count: number;
  /** Primer nombre del primer cliente (para «Agenda a Ana…»). */
  firstName: string | null;
}

/** De la página de GET /patients (limit 1) a «hay o no hay clientes». */
export function clientsInfo(
  s: Loaded<{ items: Patient[]; nextCursor: string | null }>,
): ClientsInfo | null {
  const page = known(s);
  if (!page || !Array.isArray(page.items)) return null;
  const first = page.items[0];
  return {
    count: page.items.length > 0 || page.nextCursor ? 1 : 0,
    firstName: first?.alias.trim().split(/\s+/)[0] || null,
  };
}

/** El paciente ya eligió cómo pagar o pagó: respondió por WhatsApp. */
const ANSWERED: ReadonlySet<Charge["status"]> = new Set([
  "sending",
  "pending",
  "verified",
]);
/** Cobro aprobado que espera al paciente. */
const UNPAID: ReadonlySet<Charge["status"]> = new Set(["offered", "pending"]);

export interface ChargesInfo {
  /** Hay al menos una cita o cobro (cualquier estado). */
  any: boolean;
  /** Hay al menos un cobro aprobado (ya salió de borrador). */
  approved: boolean;
  /** Cobros aprobados que siguen sin pagarse. */
  unpaid: number;
  /** Algún cliente ya contestó por WhatsApp (eligió cómo pagar o pagó). */
  answered: boolean;
}

export function chargesInfo(items: readonly Charge[]): ChargesInfo {
  return {
    any: items.length > 0,
    approved: items.some(
      (c) =>
        !!c.approvedAt || (c.status !== "draft" && c.status !== "cancelled"),
    ),
    unpaid: items.filter((c) => UNPAID.has(c.status)).length,
    answered: items.some((c) => ANSWERED.has(c.status)),
  };
}

/** Citas de hoy que siguen sin cobro (borrador, no canceladas). */
export function unchargedToday(items: readonly Charge[]): number {
  return items.filter(
    (c) => c.status === "draft" && c.attendance !== "cancelled",
  ).length;
}

export function calendarConnected(items: readonly Connection[]): boolean {
  return items.some(
    (c) => c.provider === "google-calendar" && c.state === "active",
  );
}

export interface AccountSignals {
  /** Pasos por aprobar. */
  pending: number | null;
  clients: ClientsInfo | null;
  charges: ChargesInfo | null;
  /** Citas de hoy sin cobro. */
  today: number | null;
  calendar: boolean | null;
  /** Estado de la CLABE; "none" si la cuenta no tiene banco propio. */
  bank: BankStatus | "none" | null;
  /**
   * GET /me → clientChannel. `window`: sin plantilla, el cliente escribe
   * primero (solo entonces hay paso de WhatsApp). `template`, ausente o aún
   * cargando: null/«template», sin ese paso.
   */
  clientChannel: ClientChannel | null;
  /**
   * GET /me → canCharge. false: la CLABE aún no está activa y el servidor
   * exige CLABE propia; a los clientes solo se les pide confirmar asistencia.
   */
  canCharge: boolean | null;
}

export const UNKNOWN_SIGNALS: AccountSignals = {
  pending: null,
  clients: null,
  charges: null,
  today: null,
  calendar: null,
  bank: null,
  clientChannel: null,
  canCharge: null,
};
