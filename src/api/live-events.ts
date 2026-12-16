// El flujo de eventos de toda la app y su relación con el estado de la app
// (AppState de React Native), sin depender de React Native para probarse.
//
// - En segundo plano se cierra (el push avisa) y se guarda el cursor.
// - Al volver al frente se conecta de inmediato con Last-Event-ID: lo que pasó
//   mientras no se veía llega en el replay, sin esperar al vigilante.
import { type EventStream, type SseOptions, startEventStream } from "./sse";

export type AppStateName =
  | "active"
  | "background"
  | "inactive"
  | "unknown"
  | "extension";

export interface LiveEvents {
  /** Lo que reporta AppState en cada cambio. */
  appState(state: AppStateName): void;
  stop(): void;
  lastEventId(): string | undefined;
}

export function createLiveEvents(
  opts: Omit<SseOptions, "lastEventId"> & {
    lastEventId?: string;
    /** Solo pruebas: otro cliente SSE. */
    start?: typeof startEventStream;
  },
): LiveEvents {
  const start = opts.start ?? startEventStream;
  let lastId = opts.lastEventId;
  let stream: EventStream | null = null;

  const connect = () => {
    stream?.stop();
    stream = start({
      ...opts,
      lastEventId: lastId,
      onEvent: (e) => {
        lastId = e.id || lastId;
        opts.onEvent(e);
      },
    });
  };
  const disconnect = () => {
    if (stream) lastId = stream.lastEventId() ?? lastId;
    stream?.stop();
    stream = null;
  };

  connect();

  return {
    appState(state) {
      if (state === "background") disconnect();
      else if (state === "active") {
        // Volvió del segundo plano: conectar de nuevo. Si solo estuvo
        // «inactive» (un diálogo, la cortina), se reconecta igual: es barato
        // con el cursor y un flujo pudo quedar mudo mientras tanto.
        if (stream) {
          lastId = stream.lastEventId() ?? lastId;
          stream.reconnect();
        } else connect();
      }
    },
    stop: disconnect,
    lastEventId: () => stream?.lastEventId() ?? lastId,
  };
}
