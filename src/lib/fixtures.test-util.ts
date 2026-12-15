// Datos de prueba compartidos (sin reloj: todo con fechas fijas).
import type { Charge, Payment, Plan } from "../api/types";

export const NOW = Date.parse("2026-12-15T18:00:00Z"); // 12:00 en CDMX
export const TODAY = "2026-12-15";

export function charge(id: string, over: Partial<Charge> = {}): Charge {
  return {
    id,
    patient: { id: null, alias: `Paciente ${id}`, phoneLast4: "0000" },
    amountMinor: 55_000,
    concept: "Consulta",
    appointmentAt: "2026-12-15T16:00:00Z",
    status: "pending",
    attendance: "scheduled",
    createdAt: "2026-12-15T14:00:00Z",
    ...over,
  };
}

export function payment(
  chargeId: string,
  verifiedAt: string,
  amountMinor = 55_000,
): Payment {
  return { chargeId, alias: `Paciente ${chargeId}`, amountMinor, verifiedAt };
}

export function plan(id: string, over: Partial<Plan> = {}): Plan {
  return {
    id,
    status: "done",
    source: "assistant",
    createdAt: "2026-12-15T15:00:00Z",
    expiresAt: "2026-12-15T15:10:00Z",
    steps: [
      { n: 1, kind: "charge", summary: "Cobrar a *Ana* $550", state: "done" },
    ],
    ...over,
  };
}
