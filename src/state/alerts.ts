// Avisos de pacientes de esta sesión. El backend no guarda un historial de
// `patient.alert` (solo ids por SSE y push), así que la lista vive en memoria
// mientras la app esté abierta; ver `lib/alerts.ts`.
import { useSyncExternalStore } from "react";
import type { PushData } from "../api/types";
import {
  type AlertItem,
  addAlert,
  markAllSeen,
  type RawAlert,
  unreadCount,
} from "../lib/alerts";

let feed: readonly AlertItem[] = [];
const listeners = new Set<() => void>();

function set(next: readonly AlertItem[]) {
  if (next === feed) return;
  feed = next;
  for (const l of listeners) l();
}

export const alerts = {
  add: (raw: RawAlert) => set(addAlert(feed, raw)),
  /** Un push que llegó sin SSE (app en segundo plano): no trae id de evento. */
  addFromPush(data: PushData, key: string) {
    if (data.type !== "patient.alert" || !data.chargeId) return;
    set(
      addAlert(feed, {
        id: `push-${key}`,
        at: new Date().toISOString(),
        chargeId: data.chargeId,
        kind: data.kind ?? "unknown",
        planId: data.planId,
      }),
    );
  },
  markSeen: () => set(markAllSeen(feed)),
  clear: () => set([]),
  get: () => feed,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  },
};

export function useAlerts(): readonly AlertItem[] {
  return useSyncExternalStore(alerts.subscribe, alerts.get, alerts.get);
}

export function useUnreadAlerts(): number {
  return unreadCount(useAlerts());
}
