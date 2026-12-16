// Red de seguridad del chat: mientras ella espera respuesta, se vuelve a pedir
// el historial por REST cada pocos segundos. La respuesta normalmente llega
// por el evento `chat.message`, pero un flujo SSE mudo (emulador, red móvil,
// proxy) no avisa y los puntos se quedaban hasta la paciencia de 90 s. Se
// detiene en cuanto ya no se espera nada o se acaba la paciencia. Lo que traen
// el evento y esta consulta se junta con `mergeMessages` (por id), así que un
// mensaje nunca se ve dos veces.

/** Cada cuánto se vuelve a pedir el historial mientras se espera. */
export const REPLY_POLL_MS = 4000;

export interface ReplyPollOptions {
  /** Pide el historial reciente (lo mismo que hace el evento). */
  load: () => Promise<void>;
  /** ¿Sigue esperando respuesta? En cuanto diga que no, se detiene. */
  waiting: () => boolean;
  /** Ya no se consulta después de este instante (ms). */
  until: number;
  intervalMs?: number;
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (t: unknown) => void;
}

/** Empieza a consultar; devuelve con qué detenerlo. */
export function startReplyPoll(opts: ReplyPollOptions): () => void {
  const interval = opts.intervalMs ?? REPLY_POLL_MS;
  const now = opts.now ?? Date.now;
  const setTimer =
    opts.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  const clearTimer =
    opts.clearTimer ??
    ((t: unknown) => clearTimeout(t as ReturnType<typeof setTimeout>));
  let stopped = false;
  let timer: unknown;

  const schedule = () => {
    if (stopped || !opts.waiting() || now() + interval > opts.until) return;
    timer = setTimer(tick, interval);
  };
  async function tick() {
    if (stopped || !opts.waiting()) return;
    try {
      await opts.load();
    } catch {
      // Un fallo de red no corta la espera: se intenta en el siguiente turno.
    }
    schedule();
  }

  schedule();
  return () => {
    stopped = true;
    clearTimer(timer);
  };
}
