// Qué hacer con cada aviso push, sin depender de Expo (se prueba en Node).
// `src/push.ts` le pasa lo que entrega expo-notifications:
//
// - Toque (app cerrada, en segundo plano o abierta) → navega a la pantalla
//   del tipo. Si todavía no hay sesión de operadora o la navegación no está
//   lista (arranque en frío), la ruta queda pendiente hasta `setReady(true)`.
// - Llega con la app abierta → banner dentro de la app (no el del sistema);
//   tocarlo navega igual que el aviso.
import type { PushData } from "../api/types";
import {
  bannerAction,
  createDedupe,
  type PushRoute,
  parsePushData,
  routeForPush,
} from "./notifications";

/** Lo que se usa de `Notification` de expo-notifications. */
export interface NotificationLike {
  request: {
    identifier: string;
    content: { title?: string | null; body?: string | null; data?: unknown };
  };
}

export interface NotificationResponseLike {
  notification: NotificationLike;
}

export interface Banner {
  key: string;
  title: string;
  body: string;
  action: string;
  data: PushData;
}

export interface PushControllerOptions {
  navigate(route: PushRoute): void;
  /**
   * Se tocó un aviso de pago confirmado (`payment.verified`): la app muestra su
   * «¡Ya cayó!». Igual que la ruta, espera a que haya sesión y navegación.
   */
  onPayment?(chargeId: string): void;
  /**
   * Llegó o se tocó un aviso de un paciente (`patient.alert`): la app lo suma a
   * «Avisos» (con la app cerrada solo el push lo trae; el SSE no).
   */
  onAlert?(data: PushData, key: string): void;
  /**
   * ¿La pantalla de chat está a la vista? Entonces un `chat.message` no abre
   * banner: la respuesta ya se ve en el chat y el banner la repetiría.
   */
  isChatOpen?(): boolean;
  /** Cuánto dura el banner a la vista (ms). */
  bannerMs?: number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (t: unknown) => void;
}

export function createPushController(opts: PushControllerOptions) {
  const bannerMs = opts.bannerMs ?? 6000;
  const setTimer =
    opts.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  const clearTimer =
    opts.clearTimer ??
    ((t: unknown) => clearTimeout(t as ReturnType<typeof setTimeout>));
  const fresh = createDedupe();
  const listeners = new Set<() => void>();
  let ready = false;
  let pending: PushRoute | null = null;
  let pendingPayment: string | null = null;
  let banner: Banner | null = null;
  let timer: unknown = null;

  const changed = () => {
    for (const l of listeners) l();
  };

  function go(route: PushRoute) {
    if (ready) opts.navigate(route);
    else pending = route;
  }

  function opened(data: PushData) {
    go(routeForPush(data));
    if (data.type !== "payment.verified" || !data.chargeId) return;
    if (ready) opts.onPayment?.(data.chargeId);
    else pendingPayment = data.chargeId;
  }

  function dismiss() {
    if (timer !== null) clearTimer(timer);
    timer = null;
    if (banner) {
      banner = null;
      changed();
    }
  }

  return {
    /** Tocó un aviso del sistema (incluido el que abrió la app). */
    handleResponse(r: NotificationResponseLike | null | undefined): boolean {
      if (!r) return false;
      const data = parsePushData(r.notification.request.content.data);
      if (!data || !fresh(r.notification.request.identifier)) return false;
      if (banner?.key === r.notification.request.identifier) dismiss();
      if (data.type === "patient.alert")
        opts.onAlert?.(data, r.notification.request.identifier);
      opened(data);
      return true;
    },

    /** Llegó un aviso con la app en primer plano. */
    handleForeground(n: NotificationLike): boolean {
      const data = parsePushData(n.request.content.data);
      if (!data || !ready) return false;
      if (data.type === "chat.message" && opts.isChatOpen?.()) return false;
      if (data.type === "patient.alert")
        opts.onAlert?.(data, n.request.identifier);
      if (timer !== null) clearTimer(timer);
      banner = {
        key: n.request.identifier,
        title: n.request.content.title ?? "En Corto",
        body: n.request.content.body ?? "",
        action: bannerAction(data.type),
        data,
      };
      timer = setTimer(dismiss, bannerMs);
      changed();
      return true;
    },

    /** Tocó el banner dentro de la app. */
    openBanner() {
      const b = banner;
      if (!b) return;
      fresh(b.key);
      dismiss();
      opened(b.data);
    },

    dismiss,

    /** Ya se decidió ese plan: su aviso «por aprobar» sobra. */
    dismissPlan(planId: string) {
      const d = banner?.data;
      if (d && d.type === "plan.created" && d.planId === planId) dismiss();
    },

    /** Hay sesión de operadora y la navegación ya está montada. */
    setReady(value: boolean) {
      ready = value;
      if (!value) {
        dismiss();
        return;
      }
      if (pending) {
        const route = pending;
        pending = null;
        opts.navigate(route);
      }
      if (pendingPayment) {
        const chargeId = pendingPayment;
        pendingPayment = null;
        opts.onPayment?.(chargeId);
      }
    },

    getBanner: (): Banner | null => banner,
    getPending: (): PushRoute | null => pending,

    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export type PushController = ReturnType<typeof createPushController>;
