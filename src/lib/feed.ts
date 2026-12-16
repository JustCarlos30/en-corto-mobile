// El Feed: una sola lista de lo que «cae». Se arma con lo que ya existe:
// pagos confirmados (/payments), cobros y su estado (/charges), recordatorios
// mandados (pasos `remind` hechos en /plans), pedidos de pacientes por aprobar
// y los avisos de pacientes de esta sesión (`patient.alert`, que el backend no
// guarda). No hay un endpoint de feed: el orden y las frases son de aquí.
import type { Charge, Payment, Plan } from "../api/types";
import type { AgentId } from "./agents";
import { type AlertItem, alertText } from "./alerts";
import { formatMoney } from "./format";
import { plainText } from "./plans";

export type FeedKind =
  | "paid"
  | "charge-sent"
  | "charge-expired"
  | "charge-rejected"
  | "charge-cancelled"
  | "charge-unknown"
  | "reminder"
  | "move-request"
  | "alert";

export interface FeedItem {
  id: string;
  at: string;
  kind: FeedKind;
  title: string;
  text: string;
  tone: "ok" | "wait" | "bad" | "off";
  agent: AgentId;
  chargeId?: string;
  planId?: string;
  /** Solo los avisos de la sesión: si ya lo vio. */
  unseen?: boolean;
}

const CHARGE: Partial<
  Record<
    Charge["status"],
    { kind: FeedKind; title: string; tone: FeedItem["tone"] }
  >
> = {
  offered: { kind: "charge-sent", title: "Cobro enviado", tone: "wait" },
  sending: { kind: "charge-sent", title: "Cobro enviado", tone: "wait" },
  pending: { kind: "charge-sent", title: "Cobro enviado", tone: "wait" },
  expired: { kind: "charge-expired", title: "Cobro vencido", tone: "bad" },
  rejected: { kind: "charge-rejected", title: "Cobro rechazado", tone: "bad" },
  cancelled: {
    kind: "charge-cancelled",
    title: "Cobro cancelado",
    tone: "off",
  },
  unknown: {
    kind: "charge-unknown",
    title: "Confirmando con el banco",
    tone: "wait",
  },
};

/** Cuándo «cayó» lo que dice el estado del cobro (la mejor hora que hay). */
function chargeAt(c: Charge): string {
  if (c.status === "expired" && c.expiresAt) return c.expiresAt;
  return c.approvedAt ?? c.createdAt;
}

export interface FeedInput {
  payments: readonly Payment[];
  charges: readonly Charge[];
  plans: readonly Plan[];
  alerts: readonly AlertItem[];
  now: number;
}

export function buildFeed({
  payments,
  charges,
  plans,
  alerts,
  now,
}: FeedInput): FeedItem[] {
  const byCharge = new Map(charges.map((c) => [c.id, c]));
  const items: FeedItem[] = [];

  for (const p of payments)
    items.push({
      id: `paid-${p.chargeId}`,
      at: p.verifiedAt,
      kind: "paid",
      title: "¡Ya cayó!",
      text: `${p.alias} pagó ${formatMoney(p.amountMinor)}${p.concept ? ` · ${p.concept}` : ""}`,
      tone: "ok",
      agent: "banco",
      chargeId: p.chargeId,
    });

  for (const c of charges) {
    const look = CHARGE[c.status];
    // `verified` ya va como pago; `draft` todavía no sale a ningún lado.
    if (!look) continue;
    items.push({
      id: `charge-${c.id}`,
      at: chargeAt(c),
      kind: look.kind,
      title: look.title,
      text: `${c.patient.alias} · ${formatMoney(c.amountMinor)}`,
      tone: look.tone,
      agent: "en-corto",
      chargeId: c.id,
    });
  }

  for (const p of plans) {
    if (
      p.source === "patient" &&
      p.status === "pending" &&
      Date.parse(p.expiresAt) > now
    ) {
      items.push({
        id: `move-${p.id}`,
        at: p.createdAt,
        kind: "move-request",
        title: "Quiere cambiar su cita",
        text: plainText(
          p.steps[0]?.summary ?? "Un cliente pidió otro horario.",
        ),
        tone: "wait",
        agent: "agenda",
        planId: p.id,
      });
    }
    for (const st of p.steps) {
      if (st.kind !== "remind" || st.state !== "done") continue;
      items.push({
        id: `remind-${p.id}-${st.n}`,
        at: p.createdAt,
        kind: "reminder",
        title: /^Programado para/.test(st.result ?? "")
          ? "Recordatorio programado"
          : "Recordatorio enviado",
        text: plainText(st.summary),
        tone: "off",
        agent: "recordatorio",
        planId: p.id,
      });
    }
  }

  for (const a of alerts) {
    const c = byCharge.get(a.chargeId);
    const t = alertText(a.kind, c?.patient.alias);
    items.push({
      id: `alert-${a.id}`,
      at: a.at,
      kind: "alert",
      title: t.title,
      text: c ? `${c.patient.alias} · ${t.hint}` : t.hint,
      tone: t.tone,
      agent: a.kind === "move_requested" ? "agenda" : "quien",
      chargeId: a.chargeId,
      ...(a.planId ? { planId: a.planId } : {}),
      unseen: !a.seen,
    });
  }

  const seen = new Set<string>();
  return items
    .filter((i) => {
      if (seen.has(i.id)) return false;
      seen.add(i.id);
      return true;
    })
    .sort((a, b) => b.at.localeCompare(a.at));
}

export type FeedFilter = "todo" | "pagos" | "cobros" | "pacientes";

export const FEED_FILTERS: { value: FeedFilter; label: string }[] = [
  { value: "todo", label: "Todo" },
  { value: "pagos", label: "Pagos" },
  { value: "cobros", label: "Cobros" },
  { value: "pacientes", label: "Clientes" },
];

export function filterFeed(
  items: readonly FeedItem[],
  f: FeedFilter,
): FeedItem[] {
  if (f === "todo") return [...items];
  if (f === "pagos") return items.filter((i) => i.kind === "paid");
  if (f === "cobros")
    return items.filter(
      (i) => i.kind.startsWith("charge-") || i.kind === "reminder",
    );
  return items.filter((i) => i.kind === "alert" || i.kind === "move-request");
}
