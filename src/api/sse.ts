// Cliente SSE para GET /v1/events con el bearer en la cabecera (nunca en la
// URL, DECISIONS D4). EventSource del navegador no deja mandar cabeceras, así
// que se lee el cuerpo con fetch en streaming (`expo/fetch` en Expo).
//
// - Reanuda con Last-Event-ID.
// - `event: reset` → el cursor venció: avisa para recargar por REST.
// - El servidor corta a los 10 min y manda `: ping` cada 25 s: al terminar el
//   flujo se reconecta; ante errores, con espera creciente.
// - 401 → pide una rotación de tokens; si no hay sesión, se detiene.
//
// No depende de React Native para poder probarse en Node.
import type { AppEvent } from "./types";

export interface StreamReader {
  read(): Promise<{ done: boolean; value?: Uint8Array }>;
  cancel?(): Promise<void> | void;
}

/** Lo mínimo que se usa de la respuesta (lo cumplen fetch, expo/fetch y el mock). */
export interface SseResponse {
  ok: boolean;
  status: number;
  body: { getReader(): StreamReader } | null;
}

export type SseFetch = (
  url: string,
  init: { headers: Record<string, string>; signal: AbortSignal },
) => Promise<SseResponse>;

export type SseStatus = "connecting" | "open" | "waiting" | "stopped";

export interface SseOptions {
  url: string;
  fetch: SseFetch;
  getToken: () => Promise<string | null>;
  /** Tras un 401: intenta rotar tokens. `false` = sin sesión, detenerse. */
  onUnauthorized: () => Promise<boolean>;
  onEvent: (event: AppEvent) => void;
  onReset: () => void;
  onStatus?: (status: SseStatus) => void;
  lastEventId?: string;
  /** Espera antes del intento n (1, 2, …) tras un error. */
  backoff?: (attempt: number) => number;
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
}

export const defaultBackoff = (attempt: number): number =>
  Math.min(30_000, 1000 * 2 ** Math.min(attempt - 1, 5));

function abortableSleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const t = setTimeout(done, ms);
    function done() {
      clearTimeout(t);
      signal.removeEventListener("abort", done);
      resolve();
    }
    signal.addEventListener("abort", done);
  });
}

export interface RawSseEvent {
  id?: string;
  event: string;
  data: string;
  retry?: number;
}

/** Parser incremental de text/event-stream (WHATWG). */
export function createSseParser(dispatch: (e: RawSseEvent) => void) {
  let buffer = "";
  let data: string[] = [];
  let event = "";
  let id: string | undefined;
  let retry: number | undefined;

  function line(raw: string) {
    if (raw === "") {
      if (data.length > 0 || event) {
        dispatch({
          id,
          event: event || "message",
          data: data.join("\n"),
          retry,
        });
      }
      data = [];
      event = "";
      id = undefined;
      retry = undefined;
      return;
    }
    if (raw.startsWith(":")) return; // comentario (": ping")
    const colon = raw.indexOf(":");
    const field = colon === -1 ? raw : raw.slice(0, colon);
    let value = colon === -1 ? "" : raw.slice(colon + 1);
    if (value.startsWith(" ")) value = value.slice(1);
    if (field === "data") data.push(value);
    else if (field === "event") event = value;
    else if (field === "id" && !value.includes("\0")) id = value;
    else if (field === "retry" && /^\d+$/.test(value)) retry = Number(value);
  }

  return {
    push(chunk: string) {
      buffer += chunk;
      // Un \r al final puede ser la mitad de un \r\n: se guarda para el siguiente trozo.
      const hold = buffer.endsWith("\r") ? "\r" : "";
      if (hold) buffer = buffer.slice(0, -1);
      const parts = buffer.split(/\r\n|\r|\n/);
      buffer = (parts.pop() ?? "") + hold;
      for (const p of parts) line(p);
    },
  };
}

export function startEventStream(opts: SseOptions) {
  const controller = new AbortController();
  const backoff = opts.backoff ?? defaultBackoff;
  const sleep = opts.sleep ?? abortableSleep;
  let lastEventId = opts.lastEventId;
  let retryMs = 1000;
  let stopped = false;

  const status = (s: SseStatus) => opts.onStatus?.(s);

  function handle(raw: RawSseEvent) {
    if (raw.retry !== undefined) retryMs = raw.retry;
    if (raw.event === "reset") {
      lastEventId = raw.id;
      opts.onReset();
      return;
    }
    if (raw.id !== undefined) lastEventId = raw.id;
    if (!raw.data) return;
    try {
      const parsed = JSON.parse(raw.data) as AppEvent;
      opts.onEvent({
        ...parsed,
        id: parsed.id ?? raw.id ?? "",
        type: parsed.type ?? raw.event,
      });
    } catch {
      // Evento mal formado: se ignora, el siguiente refresco por REST lo corrige.
    }
  }

  async function read(body: { getReader(): StreamReader }) {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    const parser = createSseParser(handle);
    const onAbort = () => void reader.cancel?.();
    controller.signal.addEventListener("abort", onAbort);
    try {
      while (!stopped) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) parser.push(decoder.decode(value, { stream: true }));
      }
    } finally {
      controller.signal.removeEventListener("abort", onAbort);
    }
  }

  async function loop() {
    let failures = 0;
    let unauthorized = 0;
    while (!stopped) {
      try {
        status("connecting");
        const token = await opts.getToken();
        if (!token) break;
        const headers: Record<string, string> = {
          accept: "text/event-stream",
          "cache-control": "no-cache",
          authorization: `Bearer ${token}`,
        };
        if (lastEventId) headers["last-event-id"] = lastEventId;
        const res = await opts.fetch(opts.url, {
          headers,
          signal: controller.signal,
        });
        if (res.status === 401) {
          unauthorized++;
          if (unauthorized > 2 || !(await opts.onUnauthorized())) break;
          continue;
        }
        if (!res.ok || !res.body) throw new Error(`SSE ${res.status}`);
        unauthorized = 0;
        failures = 0;
        status("open");
        await read(res.body);
        if (stopped) break;
        // El servidor cerró (corte de 10 min): reconectar pronto con el cursor.
        status("waiting");
        await sleep(retryMs, controller.signal);
      } catch {
        if (stopped) break;
        failures++;
        status("waiting");
        await sleep(backoff(failures), controller.signal);
      }
    }
    stopped = true;
    status("stopped");
  }

  const done = loop();

  return {
    stop() {
      stopped = true;
      controller.abort();
    },
    lastEventId: () => lastEventId,
    done,
  };
}

export type EventStream = ReturnType<typeof startEventStream>;
