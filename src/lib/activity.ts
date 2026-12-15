// «Ahora mismo» en la actividad del equipo: lo que está corriendo o esperando.
// Solo lo que se puede saber con datos reales: el mensaje que se está
// contestando (la espera del chat), los pasos por aprobar, los cobros enviados
// que esperan al banco y los recordatorios que el servidor dijo «Programado».
// No hay una cola de tareas en el backend: no se inventan pasos.
import type { Charge, Plan } from "../api/types";
import { type AgentId, agentForStep } from "./agents";
import { formatMoney } from "./format";
import { plainText } from "./plans";

export type LiveState =
  | "en-curso"
  | "esperando-tu-si"
  | "esperando-al-banco"
  | "programado"
  | "hecho"
  | "no-se-pudo";

export const LIVE_LABEL: Record<LiveState, string> = {
  "en-curso": "En curso",
  "esperando-tu-si": "Falta tu sí",
  "esperando-al-banco": "Falta que el banco confirme",
  programado: "Programado",
  hecho: "Hecho",
  "no-se-pudo": "No se pudo",
};

export interface LiveItem {
  key: string;
  agent: AgentId;
  text: string;
  state: LiveState;
  /** Para abrir su pantalla. */
  planId?: string;
  chargeId?: string;
  /** Cuándo empezó (para ordenar). */
  at: string;
}

export interface LiveInput {
  /** El mensaje de ella que el equipo está contestando (si hay). */
  answering: { text: string; at: string } | null;
  plans: readonly Plan[];
  charges: readonly Charge[];
}

const short = (t: string, n = 80) =>
  t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t;

/** Cobros que ya salieron y esperan que el banco confirme. */
const AT_BANK: readonly Charge["status"][] = ["offered", "pending", "unknown"];

export function runningNow(input: LiveInput): LiveItem[] {
  const out: LiveItem[] = [];
  if (input.answering)
    out.push({
      key: "chat",
      agent: "en-corto",
      text: `Contestando tu mensaje: «${short(input.answering.text, 60)}»`,
      state: "en-curso",
      at: input.answering.at,
    });
  for (const p of input.plans) {
    for (const st of p.steps) {
      if (p.status === "pending" && st.state === "pending")
        out.push({
          key: `${p.id}-${st.n}`,
          agent: agentForStep(st).id,
          text: short(plainText(st.summary)),
          state: "esperando-tu-si",
          planId: p.id,
          at: p.createdAt,
        });
      else if (
        st.kind === "remind" &&
        st.state === "done" &&
        /^programado/i.test(st.result?.trim() ?? "")
      )
        out.push({
          key: `${p.id}-${st.n}`,
          agent: "recordatorio",
          text: `${short(plainText(st.summary))} · ${plainText(st.result ?? "")}`,
          state: "programado",
          planId: p.id,
          at: p.createdAt,
        });
    }
  }
  for (const c of input.charges) {
    if (c.status === "sending")
      out.push({
        key: `charge-${c.id}`,
        agent: "en-corto",
        text: `Mandando el cobro a ${c.patient.alias} · ${formatMoney(c.amountMinor)}`,
        state: "en-curso",
        chargeId: c.id,
        at: c.approvedAt ?? c.createdAt,
      });
    else if (AT_BANK.includes(c.status) && c.attendance !== "cancelled")
      out.push({
        key: `charge-${c.id}`,
        agent: "banco",
        text: `Cobro a ${c.patient.alias} · ${formatMoney(c.amountMinor)}: el banco aún no confirma`,
        state: "esperando-al-banco",
        chargeId: c.id,
        at: c.approvedAt ?? c.createdAt,
      });
  }
  // Lo de ella primero (lo que la espera), luego lo más reciente.
  const rank: Record<LiveState, number> = {
    "en-curso": 0,
    "esperando-tu-si": 1,
    "esperando-al-banco": 2,
    programado: 3,
    hecho: 4,
    "no-se-pudo": 5,
  };
  return out.sort(
    (a, b) =>
      rank[a.state] - rank[b.state] ||
      Date.parse(b.at) - Date.parse(a.at) ||
      a.key.localeCompare(b.key),
  );
}
