// La cola de «¡Ya cayó!» de la sesión (lógica en lib/paid-moment.ts).
import { useSyncExternalStore } from "react";
import { createPaidMoments, type PaidInfo } from "../lib/paid-moment";

export const paidMoments = createPaidMoments();

/** El pago que se está celebrando ahora, o null. */
export function usePaidMoment(): PaidInfo | null {
  return useSyncExternalStore(
    paidMoments.subscribe,
    paidMoments.get,
    paidMoments.get,
  );
}
