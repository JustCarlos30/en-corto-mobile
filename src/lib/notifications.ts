// Avisos push (DECISIONS D5, esquema `PushData` del contrato). Lógica pura:
// qué pantalla abre cada tipo y qué preferencia lo controla. Sin Expo para
// poder probarse en Node; `src/push.ts` la conecta con expo-notifications.
import type {
  NotificationPreferences,
  PatientAlertKind,
  PushData,
  PushType,
} from "../api/types";

export type PushPrefKey =
  | "paymentVerified"
  | "planCreated"
  | "chatMessage"
  | "patientAlert";

/** Cada tipo de push respeta su preferencia (D5). */
export const PREF_FOR_PUSH: Record<PushType, PushPrefKey> = {
  "payment.verified": "paymentVerified",
  "plan.created": "planCreated",
  "chat.message": "chatMessage",
  "patient.alert": "patientAlert",
};

/**
 * Las preferencias que la operadora puede cambiar. `chargeUpdated` existe en
 * el contrato pero está reservada (`charge.updated` no manda push), así que
 * no se muestra.
 */
export const PUSH_PREFS: readonly {
  key: PushPrefKey;
  type: PushType;
  label: string;
  help: string;
}[] = [
  {
    key: "paymentVerified",
    type: "payment.verified",
    label: "«¡Ya cayó!»",
    help: "Cuando el banco confirma un pago.",
  },
  {
    key: "planCreated",
    type: "plan.created",
    label: "Lo que tu equipo propone",
    help: "Cuando hay algo esperando tu sí.",
  },
  {
    key: "chatMessage",
    type: "chat.message",
    label: "Respuestas de En Corto",
    help: "Cuando En Corto te contesta en el chat.",
  },
  {
    key: "patientAlert",
    type: "patient.alert",
    label: "Avisos de tus clientes",
    help: "Cuando un cliente paga, te escribe o pide cambiar su cita.",
  },
];

/** Omisiones del contrato (`default` de NotificationPreferences). */
export const PREF_DEFAULTS: Required<NotificationPreferences> = {
  paymentVerified: true,
  planCreated: true,
  chatMessage: true,
  chargeUpdated: false,
  patientAlert: true,
};

export function withPrefDefaults(
  prefs: NotificationPreferences | undefined,
): Required<NotificationPreferences> {
  return { ...PREF_DEFAULTS, ...prefs };
}

/** ¿Llega este tipo de push con estas preferencias? */
export function pushEnabled(
  type: PushType,
  prefs: NotificationPreferences | undefined,
): boolean {
  return withPrefDefaults(prefs)[PREF_FOR_PUSH[type]];
}

export const ALERT_KINDS: readonly PatientAlertKind[] = [
  "payment_sent",
  "payment_failed",
  "payment_unknown",
  "patient_message",
  "move_requested",
  "move_released",
  "attendance_confirmed",
  "patient_unreachable",
  "payment_unanswered",
  "appointment_unconfirmed",
];

const TYPES = new Set<string>(Object.keys(PREF_FOR_PUSH));
const ID = /^[A-Za-z0-9_-]{1,100}$/;

function id(v: unknown): string | undefined {
  return typeof v === "string" && ID.test(v) ? v : undefined;
}

/**
 * Lee el `data` de un push como `PushData`. Un tipo desconocido o un id que no
 * corresponde a su tipo devuelve null: el aviso solo abre la app.
 */
export function parsePushData(data: unknown): PushData | null {
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  if (typeof d.type !== "string" || !TYPES.has(d.type)) return null;
  const type = d.type as PushType;
  if (type === "payment.verified") {
    const chargeId = id(d.chargeId);
    return chargeId ? { type, chargeId } : null;
  }
  if (type === "plan.created") {
    const planId = id(d.planId);
    return planId ? { type, planId } : null;
  }
  if (type === "patient.alert") {
    // Un `kind` que no conocemos se guarda tal cual y el aviso abre el cobro.
    const chargeId = id(d.chargeId);
    if (!chargeId) return null;
    const planId = id(d.planId);
    // Un tipo nuevo se conserva (la app lo pinta neutral); solo se descarta lo que no parece un tipo.
    const kind =
      typeof d.kind === "string" && /^[a-z0-9_]{1,60}$/.test(d.kind)
        ? (d.kind as PatientAlertKind)
        : undefined;
    return {
      type,
      chargeId,
      ...(planId ? { planId } : {}),
      ...(kind ? { kind } : {}),
    };
  }
  const messageId = id(d.messageId);
  return messageId ? { type, messageId } : { type };
}

export interface PushRoute {
  pathname: string;
  params?: Record<string, string>;
}

/** Pantalla que abre tocar el aviso. */
export function routeForPush(data: PushData): PushRoute {
  switch (data.type) {
    case "payment.verified":
      return data.chargeId
        ? { pathname: "/cobro/[id]", params: { id: data.chargeId } }
        : { pathname: "/cobros" };
    case "plan.created":
      return data.planId
        ? { pathname: "/planes", params: { plan: data.planId } }
        : { pathname: "/planes" };
    case "chat.message":
      return data.messageId
        ? { pathname: "/chat", params: { message: data.messageId } }
        : { pathname: "/chat" };
    case "patient.alert":
      // Con plan «Mover cita» por aprobar abre Planes; si no, el cobro.
      if (data.planId)
        return { pathname: "/planes", params: { plan: data.planId } };
      return data.chargeId
        ? { pathname: "/cobro/[id]", params: { id: data.chargeId } }
        : { pathname: "/avisos" };
  }
}

/** Texto del banner dentro de la app cuando el aviso llega con la app abierta. */
export function bannerAction(type: PushType): string {
  switch (type) {
    case "payment.verified":
      return "Ver cobro";
    case "plan.created":
      return "Revisar";
    case "chat.message":
      return "Abrir chat";
    case "patient.alert":
      return "Ver aviso";
  }
}

/**
 * Los ids de notificación ya atendidos: el arranque en frío entrega el mismo
 * toque por `getLastNotificationResponse` y por el listener, y solo debe
 * navegar una vez.
 */
export function createDedupe(max = 50) {
  const seen: string[] = [];
  return (key: string): boolean => {
    if (seen.includes(key)) return false;
    seen.push(key);
    if (seen.length > max) seen.shift();
    return true;
  };
}
