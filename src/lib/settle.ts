// Esperar a que el worker termine algo que el api dejó en cola (cancelar un
// cobro con 202, un plan aprobado que sigue `pending`). El cambio llega por
// /events (`charge.updated`, `plan.updated`); el sondeo cubre el caso en que
// el flujo esté caído o en segundo plano.

export interface PollOptions {
  intervalMs?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve();
    const t = setTimeout(done, ms);
    function done() {
      clearTimeout(t);
      signal?.removeEventListener("abort", done);
      resolve();
    }
    signal?.addEventListener("abort", done);
  });
}

/**
 * Llama a `load` cada `intervalMs` hasta que `settled(valor)` sea verdadero.
 * Devuelve el último valor (asentado o no) al terminar, vencer o abortarse;
 * `null` si nunca se pudo leer. Los errores de red se reintentan.
 */
export async function pollUntil<T>(
  load: () => Promise<T>,
  settled: (value: T) => boolean,
  opts: PollOptions = {},
): Promise<{ value: T | null; settled: boolean }> {
  const interval = opts.intervalMs ?? 2000;
  const timeout = opts.timeoutMs ?? 30_000;
  const sleep = opts.sleep ?? defaultSleep;
  let last: T | null = null;
  let waited = 0;
  while (!opts.signal?.aborted) {
    await sleep(interval, opts.signal);
    waited += interval;
    if (opts.signal?.aborted) break;
    try {
      last = await load();
      if (settled(last)) return { value: last, settled: true };
    } catch {
      // Sin red: se vuelve a intentar en la siguiente vuelta.
    }
    if (waited >= timeout) break;
  }
  return { value: last, settled: false };
}

/** Un cobro ya no cambia por una cancelación en cola. */
export const CHARGE_CLOSED = [
  "verified",
  "expired",
  "cancelled",
  "rejected",
] as const;

export function chargeSettled(status: string): boolean {
  return (CHARGE_CLOSED as readonly string[]).includes(status);
}
