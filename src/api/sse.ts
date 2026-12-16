// Cliente SSE para GET /v1/events con el bearer en la cabecera (nunca en la
// URL, DECISIONS D4). EventSource del navegador no deja mandar cabeceras, así
// que se lee el cuerpo con fetch en streaming (`expo/fetch` en Expo).
//
// - Reanuda con Last-Event-ID.
// - `event: reset` → el cursor venció: avisa para recargar por REST.
// - El servidor corta a los 10 min y manda `: ping` cada 25 s: al terminar el
//   flujo se reconecta; ante errores, con espera creciente.
// - Vigilante: un flujo que sigue «abierto» pero ya no trae nada (emuladores
//   Android, redes móviles, proxies) no da error ni se cierra. Si en 2.5 pings
//   no llega ni un byte, se corta y se reconecta con Last-Event-ID.
// - `reconnect()` corta y vuelve a conectar ya (al volver la app al frente).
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
  /** Sin ningún byte (ping incluido) en este tiempo, se corta y se reconecta. */
  idleTimeoutMs?: number;
}

/** Cada cuánto manda el servidor `: ping` (apps/api/src/http/v1/routes/events.ts). */
export const SERVER_PING_MS = 25_000;
/** 2.5 pings sin nada: el flujo está mudo aunque parezca abierto. */
export const IDLE_TIMEOUT_MS = Math.round(SERVER_PING_MS * 2.5);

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
  const idleMs = opts.idleTimeoutMs ?? IDLE_TIMEOUT_MS;
  let lastEventId = opts.lastEventId;
  let retryMs = 1000;
  let stopped = false;
  /** La conexión (o la espera) en curso: abortarla corta solo ese intento. */
  let attempt = new AbortController();
  let reconnectNow = false;

  const status = (s: SseStatus) => opts.onStatus?.(s);
  controller.signal.addEventListener("abort", () => attempt.abort());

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

  /** Arma el vigilante del intento: cada byte que llega lo vuelve a armar. */
  function watchdog(signal: AbortController) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const arm = () => {
      clearTimeout(timer);
      if (idleMs > 0) timer = setTimeout(() => signal.abort(), idleMs);
    };
    arm();
    return { kick: arm, clear: () => clearTimeout(timer) };
  }

  async function read(
    body: { getReader(): StreamReader },
    signal: AbortSignal,
    kick: () => void,
  ) {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    const parser = createSseParser(handle);
    // No todos los lectores sueltan read() al cancelar: se corre contra el abort.
    let onAbort = () => {};
    const aborted = new Promise<{ done: true; value?: Uint8Array }>(
      (resolve) => {
        onAbort = () => {
          void Promise.resolve(reader.cancel?.()).catch(() => {});
          resolve({ done: true });
        };
        if (signal.aborted) onAbort();
        else signal.addEventListener("abort", onAbort);
      },
    );
    try {
      while (!stopped && !signal.aborted) {
        const { done, value } = await Promise.race([reader.read(), aborted]);
        if (done) break;
        kick();
        if (value) parser.push(decoder.decode(value, { stream: true }));
      }
    } finally {
      signal.removeEventListener("abort", onAbort);
    }
  }

  async function loop() {
    let failures = 0;
    let unauthorized = 0;
    while (!stopped) {
      attempt = new AbortController();
      const current = attempt;
      const guard = watchdog(current);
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
          signal: current.signal,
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
        guard.kick();
        await read(res.body, current.signal, guard.kick);
        if (stopped) break;
        status("waiting");
        // Mudo (vigilante) o reconexión pedida: de inmediato, con el cursor.
        if (current.signal.aborted || reconnectNow) continue;
        // El servidor cerró (corte de 10 min): reconectar pronto con el cursor.
        await sleep(retryMs, current.signal);
      } catch {
        if (stopped) break;
        status("waiting");
        if (reconnectNow) continue;
        failures++;
        // Si el vigilante ya cortó este intento (un fetch que nunca contestó),
        // la espera va con una señal nueva para que reconnect() la despierte.
        if (current.signal.aborted) attempt = new AbortController();
        await sleep(backoff(failures), attempt.signal);
      } finally {
        guard.clear();
        if (reconnectNow) {
          reconnectNow = false;
          failures = 0;
        }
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
    /** Corta la conexión o la espera en curso y vuelve a conectar ya, con el cursor. */
    reconnect() {
      if (stopped) return;
      reconnectNow = true;
      attempt.abort();
    },
    lastEventId: () => lastEventId,
    done,
  };
}

export type EventStream = ReturnType<typeof startEventStream>;
