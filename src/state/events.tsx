// Eventos en vivo (/v1/events) para toda la app mientras hay sesión de
// operadora. Las pantallas se suscriben por tipo y recargan por REST: el
// evento solo trae IDs y estados.
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AppState } from "react-native";
import { EVENTS_URL, session, sseFetch } from "../api/client";
import { type EventStream, type SseStatus, startEventStream } from "../api/sse";
import type { AppEvent, AppEventType } from "../api/types";

type Listener = (event: AppEvent | { type: "reset" }) => void;

interface EventsValue {
  status: SseStatus;
  subscribe(listener: Listener): () => void;
}

const EventsContext = createContext<EventsValue | null>(null);

export function EventsProvider({
  children,
  enabled,
}: {
  children: ReactNode;
  enabled: boolean;
}) {
  const [status, setStatus] = useState<SseStatus>("stopped");
  const listeners = useRef(new Set<Listener>());
  const lastId = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (!enabled) return;
    let stream: EventStream | null = null;
    const emit: Listener = (e) => {
      for (const l of listeners.current) l(e);
    };
    const start = () => {
      stream?.stop();
      stream = startEventStream({
        url: EVENTS_URL,
        fetch: sseFetch,
        lastEventId: lastId.current,
        getToken: () => session.getAccessToken().catch(() => null),
        onUnauthorized: () => session.refresh().catch(() => false),
        onEvent: (e) => {
          lastId.current = e.id;
          emit(e);
        },
        onReset: () => emit({ type: "reset" }),
        onStatus: setStatus,
      });
    };
    const stop = () => {
      if (stream) lastId.current = stream.lastEventId();
      stream?.stop();
      stream = null;
    };
    start();
    // En segundo plano se cierra (el push avisa); al volver se reanuda con el cursor.
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") start();
      else if (s === "background") stop();
    });
    return () => {
      sub.remove();
      stop();
    };
  }, [enabled]);

  const value = useMemo<EventsValue>(
    () => ({
      status,
      subscribe(listener) {
        listeners.current.add(listener);
        return () => listeners.current.delete(listener);
      },
    }),
    [status],
  );

  return (
    <EventsContext.Provider value={value}>{children}</EventsContext.Provider>
  );
}

export function useEventsStatus(): SseStatus {
  return useContext(EventsContext)?.status ?? "stopped";
}

/**
 * Llama a `handler` con cada evento de los tipos dados, y también con `reset`
 * (el cursor venció: hay que recargar todo).
 */
export function useAppEvents(
  types: readonly AppEventType[],
  handler: (event: AppEvent | { type: "reset" }) => void,
): void {
  const ctx = useContext(EventsContext);
  const ref = useRef(handler);
  ref.current = handler;
  const key = types.join(",");
  useEffect(() => {
    if (!ctx) return;
    const wanted = new Set(key.split(","));
    return ctx.subscribe((e) => {
      if (e.type === "reset" || wanted.has(e.type)) ref.current(e);
    });
  }, [ctx, key]);
}
