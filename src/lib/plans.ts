// Selección de pasos de un plan para aprobar. La app solo arma el cuerpo de
// POST /plans/{id}/approve; quien decide y ejecuta es el backend.
import type { Plan } from "../api/types";

/** Pasos que todavía se pueden aprobar (los demás ya se hicieron o fallaron). */
export function selectableSteps(plan: Plan): number[] {
  return plan.steps.filter((s) => s.state === "pending").map((s) => s.n);
}

export function toggleStep(
  selected: ReadonlySet<number>,
  n: number,
): Set<number> {
  const next = new Set(selected);
  if (next.has(n)) next.delete(n);
  else next.add(n);
  return next;
}

export type ApprovalBody = { steps?: number[] };

/**
 * Cuerpo para aprobar. `null` si no hay nada que aprobar. Si se eligieron todos
 * los pasos pendientes se manda sin `steps` («Sí» a todo, como en WhatsApp);
 * si no, solo los números elegidos, ordenados.
 */
export function approvalBody(
  plan: Plan,
  selected: ReadonlySet<number>,
): ApprovalBody | null {
  const open = selectableSteps(plan);
  const chosen = open.filter((n) => selected.has(n)).sort((a, b) => a - b);
  if (chosen.length === 0) return null;
  if (chosen.length === open.length) return {};
  return { steps: chosen };
}

export function remainingMs(plan: Plan, now: number): number {
  return Math.max(0, new Date(plan.expiresAt).getTime() - now);
}

export function isActionable(plan: Plan, now: number): boolean {
  return (
    plan.status === "pending" &&
    remainingMs(plan, now) > 0 &&
    selectableSteps(plan).length > 0
  );
}

/** 299_000 → "4:59"; 3_720_000 → "1 h 02 min". */
export function formatCountdown(ms: number): string {
  const total = Math.ceil(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h} h ${String(m).padStart(2, "0")} min`;
  return `${m}:${String(s).padStart(2, "0")}`;
}
