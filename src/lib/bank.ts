// Cuenta bancaria (CLABE) como la ve la operadora. El estado y la frase
// vienen del backend (GET /me → bank): `message` se muestra tal cual; lo de
// aquí solo pone la etiqueta, el tono y qué botones tienen sentido.
import type { BankInfo, BankStatus } from "../api/types";

export type BankTone = "ok" | "wait" | "bad";

interface Look {
  label: string;
  tone: BankTone;
  /** Solo si el backend no manda `message` (servidor anterior al contrato). */
  fallback: string;
}

const LOOK: Record<BankStatus, Look> = {
  "por-registrar": {
    label: "Por registrar",
    tone: "wait",
    fallback: "Vamos a registrar tu CLABE con el banco.",
  },
  registrando: {
    label: "Registrando",
    tone: "wait",
    fallback: "Estamos registrando tu CLABE con el banco.",
  },
  pendiente: {
    label: "En revisión",
    tone: "wait",
    fallback: "El banco está revisando tu cuenta.",
  },
  activa: {
    label: "Activa",
    tone: "ok",
    fallback: "Tus cobros llegan a esta cuenta.",
  },
  rechazada: {
    label: "Rechazada",
    tone: "bad",
    fallback: "El banco rechazó la cuenta. Revisa la CLABE y el titular.",
  },
  "pendiente-manual": {
    label: "En revisión",
    tone: "wait",
    fallback: "Estamos revisando tu cuenta a mano.",
  },
};

export interface BankView {
  status: BankStatus;
  label: string;
  tone: BankTone;
  message: string;
  /** Se puede pedir otro intento sin cambiar nada (`POST /me/bank/retry`). */
  canRetry: boolean;
  /** Corregir la CLABE o el titular tiene sentido (se rechazó o hay que revisarla). */
  suggestFix: boolean;
  /** El worker sigue en eso: el estado se actualiza solo (`bank.updated`). */
  working: boolean;
}

export function bankView(bank: BankInfo): BankView {
  const look = LOOK[bank.status] ?? LOOK.pendiente;
  const message = bank.message?.trim() ? bank.message : look.fallback;
  return {
    status: bank.status,
    label: look.label,
    tone: look.tone,
    message,
    // El contrato: true solo con `rechazada`. Se exigen las dos cosas.
    canRetry: bank.canRetry === true && bank.status === "rechazada",
    suggestFix: bank.status === "rechazada",
    working: ["por-registrar", "registrando", "pendiente"].includes(
      bank.status,
    ),
  };
}

/** Qué decirle si el reintento falla. */
export function retryErrorMessage(status: number, fallback: string): string {
  if (status === 409)
    return "Esta cuenta ya no se puede reintentar. Actualizamos su estado.";
  return fallback;
}

// --- La línea de estado de la CLABE ------------------------------------------
// Es la ÚNICA forma de decir el estado de la CLABE en toda la app (Listo,
// Conectores, Ajustes): «CLABE •••• 7198 · Activándose» y, debajo, cuándo se
// activa y a dónde entran los cobros mientras. Mientras pey/Banxico no la
// activan (hasta 5 días hábiles), los cobros CoDi entran a la cuenta de la
// plataforma.

export const BANK_COPY = {
  activating: "Activándose",
  active: "Activa",
  rejected: "Rechazada",
  activatingNote: "Banxico la activa en hasta 5 días hábiles.",
  /** Junto al estado de la CLABE mientras se cobra en modo prueba. */
  testModeLine:
    "Modo prueba: tus cobros CoDi llegan a una cuenta de prueba de En Corto. Usa montos chicos.",
} as const;

export interface BankLine {
  /** «CLABE •••• 7198». */
  clabe: string;
  /** Lo que va en el chip: «Activándose», «Activa» o «Rechazada». */
  label: string;
  tone: BankTone;
  /** La línea completa, tal cual se lee: «CLABE •••• 7198 · Activándose». */
  text: string;
  /** La segunda línea (solo mientras se activa). */
  note?: string;
  /** Rechazada: la frase del banco (el texto de error de siempre). */
  error?: string;
  canRetry: boolean;
  suggestFix: boolean;
}

export function bankLine(bank: BankInfo, clabeMasked: string): BankLine {
  const v = bankView(bank);
  const clabe = `CLABE ${clabeMasked}`;
  const base = { clabe, canRetry: v.canRetry, suggestFix: v.suggestFix };
  if (v.status === "activa")
    return {
      ...base,
      label: BANK_COPY.active,
      tone: "ok",
      text: `${clabe} · ${BANK_COPY.active}`,
    };
  if (v.status === "rechazada")
    return {
      ...base,
      label: BANK_COPY.rejected,
      tone: "bad",
      text: `${clabe} · ${BANK_COPY.rejected}`,
      error: v.message,
    };
  return {
    ...base,
    label: BANK_COPY.activating,
    tone: "wait",
    text: `${clabe} · ${BANK_COPY.activating}`,
    note: BANK_COPY.activatingNote,
  };
}

/**
 * GET /me → `canCharge: false`: la CLABE aún no está activa y el servidor
 * exige CLABE propia. La única versión de esta frase (chat, Ajustes, cobro).
 */
export function chargeBlockedText(clients: string): string {
  return `Tu CLABE aún no está activa en pey. Mientras tanto, a tus ${clients} solo les pido confirmar su cita; no se cobra nada.`;
}

// --- Modo prueba ---------------------------------------------------------------
// Con BANK_ROUTING=on el servidor cobra aunque la CLABE de ella no esté activa:
// el dinero entra a una cuenta de prueba de la plataforma. Se lo decimos claro
// para que pruebe con montos chicos. Con BANK_ROUTING=required (`canCharge:
// false`) no se cobra: va el aviso de «solo confirmo asistencia». Nunca los dos.

export const TEST_MODE_COPY = {
  title: "Estás en modo prueba",
  body: "Mientras validamos tu CLABE, tus cobros CoDi llegan a una cuenta de prueba de En Corto para que pruebes el cobro por QR y por notificación. Usa montos chicos. Cuando tu CLABE quede activa, cada pago llega directo a tu cuenta.",
  rejectedTitle: "El banco rechazó tu CLABE",
  rejected: LOOK.rechazada.fallback,
} as const;

/**
 * Qué aviso de cobro va arriba del chat (y qué línea en Ajustes):
 * - `blocked`: `canCharge: false`, no se cobra (ChargeBlockedNotice);
 * - `test` / `test-rejected`: se cobra a la cuenta de prueba porque la CLABE no
 *   está activa (con `rechazada`, primero el rechazo y debajo el modo prueba);
 * - `null`: CLABE activa, sin banco propio o aún no se sabe.
 */
export type ChargeNoticeKind = "blocked" | "test" | "test-rejected" | null;

export function chargeNotice(
  bank: BankStatus | "none" | null,
  canCharge: boolean | null,
): ChargeNoticeKind {
  if (canCharge === false) return "blocked";
  if (canCharge === null || bank === null || bank === "none") return null;
  if (bank === "activa") return null;
  return bank === "rechazada" ? "test-rejected" : "test";
}
