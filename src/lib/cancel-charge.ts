// Cancelar un cobro sin pagar (D24): qué estados lo permiten y qué se le dice
// a ella antes de confirmar. El servidor decide (409 con su motivo); aquí solo
// se evita ofrecer la acción donde no tiene sentido.
import type { Charge, PaymentStatus } from "../api/types";

/** Borrador, enviado, pendiente, por confirmar, rechazado o vencido. Nunca pagado ni `sending`. */
export const CANCELLABLE: readonly PaymentStatus[] = [
  "draft",
  "offered",
  "pending",
  "unknown",
  "rejected",
  "expired",
];

export function canCancel(charge: Pick<Charge, "status">): boolean {
  return CANCELLABLE.includes(charge.status);
}

/** Ya se le mandó un cobro CoDi al banco del cliente: no se puede retirar. */
export function codiAlreadySent(charge: Pick<Charge, "status">): boolean {
  return (
    charge.status === "pending" ||
    charge.status === "unknown" ||
    charge.status === "expired"
  );
}

/** La pregunta de la confirmación. */
export function cancelQuestion(
  amount: string,
  alias: string,
  charge: Pick<Charge, "status">,
): string {
  return `¿Cancelar este cobro de ${amount} a ${alias}? Se cierra su conversación y ya no se le manda nada.${
    codiAlreadySent(charge) ? ` ${CODI_WARNING}` : ""
  }`;
}

export const CODI_WARNING =
  "El cobro CoDi que ya le llegó no se puede retirar de su banco: si lo paga, el pago cuenta igual y nunca se cobra dos veces.";
