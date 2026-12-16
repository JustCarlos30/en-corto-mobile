// Selección de pasos de un plan para aprobar. La app solo arma el cuerpo de
// POST /plans/{id}/approve; quien decide y ejecuta es el backend.
import type { Plan, PlanStep } from "../api/types";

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

/** Pedido de un paciente («Mover cita»): lo propone el paciente, no tú. */
export function isPatientRequest(plan: Plan): boolean {
  return plan.source === "patient";
}

export interface PlanOrigin {
  label: string;
  /** Un pedido del paciente se marca aparte para que no se confunda con lo tuyo. */
  patientRequest: boolean;
}

export function planOrigin(plan: Plan): PlanOrigin {
  switch (plan.source) {
    case "patient":
      return { label: "Pedido de un cliente", patientRequest: true };
    case "app":
      return { label: "Tuyo, desde la app", patientRequest: false };
    default:
      return { label: "De tu equipo", patientRequest: false };
  }
}

/**
 * Pendientes ordenados: primero los pedidos de pacientes (vencen antes y hay
 * alguien esperando), luego lo tuyo; dentro de cada grupo, el que vence antes.
 */
export function sortPending(plans: readonly Plan[]): Plan[] {
  return [...plans].sort((a, b) => {
    const pa = isPatientRequest(a) ? 0 : 1;
    const pb = isPatientRequest(b) ? 0 : 1;
    return pa - pb || a.expiresAt.localeCompare(b.expiresAt);
  });
}

/** El texto del aviso de «Hoy» para uno o varios planes por aprobar. */
export function pendingSummary(plans: readonly Plan[]): {
  title: string;
  text: string;
} {
  const n = plans.length;
  const requests = plans.filter(isPatientRequest).length;
  const title =
    n === 1
      ? "Tu equipo propone algo por aprobar"
      : `Tu equipo propone ${n} cosas por aprobar`;
  const parts: string[] = [];
  if (requests === 1 && n === 1)
    parts.push("Un paciente pidió cambiar su cita.");
  else if (requests === 1)
    parts.push("Uno es un paciente que pidió cambiar su cita.");
  else if (requests > 1)
    parts.push(`${requests} son pacientes que pidieron cambiar su cita.`);
  parts.push(
    n === 1
      ? "Nada se hace hasta que lo apruebes. Toca para revisarlo."
      : "Nada se hace hasta que los apruebes. Toca para revisarlos.",
  );
  return { title, text: parts.join(" ") };
}

/** 409 al aprobar o rechazar: venció, ya se decidió o lo reemplazó otro. */
export const PLAN_STALE_MESSAGE =
  "Esto ya no está vigente: venció, ya se decidió o lo reemplazó algo más nuevo. Lo actualizo.";

/**
 * El servidor escribe los textos para WhatsApp: `*Alias*` es negrita ahí pero
 * en la app se vería con asteriscos. Se quitan solo esos pares, el resto va igual.
 */
export function plainText(text: string): string {
  return text
    .replace(/\*([^*\n]+)\*/g, "$1")
    .replace(EMOJI, "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/^[ \t]+/gm, "")
    .trim();
}

// El servidor redacta para WhatsApp (emojis y números en tecla). En la app el
// estado lo dicen las marcas y los agentes, así que los emojis se quitan.
const EMOJI =
  /[0-9#*]\uFE0F?\u20E3|[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u2139]|\uFE0F|\u200D/gu;

/**
 * Un paso en dos partes: lo que hace y el detalle («Agendar Cita Carla» y
 * «mar 15 de dic, 14:00»). El servidor los separa con « · ».
 */
export function stepParts(summary: string): { title: string; detail: string } {
  const [title = "", ...rest] = plainText(summary).split(" · ");
  return { title: title.trim(), detail: rest.join(" · ").trim() };
}

/** ¿La línea es parte de la lista para WhatsApp («1️⃣ …», «ℹ️ …», «👉 ¿Lo hago?»)? */
const LIST_LINE =
  /^\s*(?:[0-9#*]\uFE0F?\u20E3|[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]|\u2139|Para elegir solo algunos)/u;

/**
 * El texto de un mensaje del equipo. Si trae una propuesta, los pasos y el
 * «¿Lo hago? Responde Sí o No» ya van abajo como tarjeta: aquí solo queda lo
 * que dijo.
 */
export function messageText(text: string, hasPlan: boolean): string {
  const lines = hasPlan
    ? text.split("\n").filter((l) => !LIST_LINE.test(l))
    : text.split("\n");
  return plainText(lines.join("\n")).replace(/\n{3,}/g, "\n\n");
}

/** Un resultado de paso que trae aviso (`done` con «⚠️ …» o `failed`). */
export function isWarning(step: { state: string; result?: string }): boolean {
  return (
    step.state === "failed" ||
    (step.result?.trimStart().startsWith("⚠️") ?? false)
  );
}

/**
 * Las tres etapas de un cobro o recordatorio, con las mismas palabras en todas
 * partes: «Por aprobar» → «Mandado, esperando al banco» (o «Programado para
 * HH:MM») → «¡Ya cayó!». Un paso `done` de cobro todavía no es un pago.
 */
export interface StepBadge {
  label: string;
  tone: "ok" | "wait" | "off" | "bad";
}

/** En qué va hoy el cobro de un paso `done` (D37); lo escribe el servidor. */
export type ChargeState = NonNullable<PlanStep["chargeState"]>;

const CHARGE_TONE: Record<ChargeState["status"], StepBadge["tone"]> = {
  waiting: "wait",
  paid: "ok",
  confirmed: "ok",
  attended: "ok",
  missed: "off",
  cancelled: "off",
  expired: "off",
};

export function stepBadge(step: {
  kind: string;
  state: string;
  result?: string;
  chargeState?: ChargeState;
}): StepBadge {
  if (step.state === "pending") return { label: "Por aprobar", tone: "wait" };
  if (step.state === "failed") return { label: "No se hizo", tone: "bad" };
  if (step.state === "skipped") return { label: "Omitido", tone: "off" };
  // Servidor con D37: la etiqueta y el estado salen del cobro tal como va hoy.
  const cs = step.chargeState;
  if (cs?.label.trim())
    return { label: cs.label.trim(), tone: CHARGE_TONE[cs.status] ?? "wait" };
  const scheduled = /^Programado para (\d{1,2}:\d{2})/.exec(step.result ?? "");
  if (scheduled)
    return { label: `Programado para ${scheduled[1]}`, tone: "wait" };
  // Servidor anterior (sin `chargeState`): un cobro hecho todavía no es un pago.
  if (step.kind === "charge" || step.kind === "chargeNew")
    return { label: "Mandado, esperando al banco", tone: "wait" };
  return { label: "Hecho", tone: "ok" };
}

/**
 * ¿Hay que volver a pedir este plan con un `charge.updated` o
 * `payment.verified`? Un pago no publica `plan.updated`, pero cambia el
 * `chargeState` de sus pasos. Solo si un paso de cobro hecho es de ese cobro
 * (o, si el evento no trae `chargeId`, si tiene algún paso de cobro hecho).
 */
export function planTouchedByCharge(
  plan: Pick<Plan, "steps">,
  chargeId: string | undefined,
): boolean {
  return plan.steps.some(
    (st) =>
      (st.kind === "charge" || st.kind === "chargeNew") &&
      st.state === "done" &&
      (chargeId === undefined || st.chargeState?.chargeId === chargeId),
  );
}

/** Por qué un plan ya no está por aprobar, sin confundir vencido con reemplazado. */
export function planEndedTitle(
  plan: { status: string; expiresAt: string },
  now: number,
): string {
  if (plan.status === "done") return "Hecho";
  if (plan.status === "rejected") return "Lo rechazaste · no se hizo nada";
  return Date.parse(plan.expiresAt) > now
    ? "Lo reemplazó algo más nuevo · no se hizo nada"
    : "Venció · no se hizo nada";
}

/** Etiqueta corta del estado de un plan, con «Reemplazado» cuando lo fue. */
export function planStatusLabel(
  plan: { status: string; expiresAt: string },
  now: number,
): string {
  if (plan.status === "pending") return "Por aprobar";
  if (plan.status === "done") return "Aprobado";
  if (plan.status === "rejected") return "Rechazado";
  return Date.parse(plan.expiresAt) > now ? "Reemplazado" : "Venció";
}
