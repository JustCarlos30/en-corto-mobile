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
