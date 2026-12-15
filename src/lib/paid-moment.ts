// «¡Ya cayó!» a pantalla completa. Cola de avisos de pago confirmado (sin React
// ni Expo, se prueba en Node). Quien llama decide cuándo mostrar: un evento
// `payment.verified` con la app abierta, o el toque de un push.
export type MomentSource = "event" | "push";

export interface PaidInfo {
  chargeId: string;
  source: MomentSource;
  /** Con el evento llegan alias y monto; con un push solo el cobro. */
  alias?: string;
  amountMinor?: number;
}

/** Un pago confirmado hace más que esto ya no se celebra: se ve en Hoy. */
export const FRESH_MS = 10 * 60_000;

/** ¿El pago se confirmó hace poco? (al reconectar llegan eventos viejos). */
export function isFresh(
  verifiedAt: string | undefined,
  now: number,
  maxMs = FRESH_MS,
): boolean {
  if (!verifiedAt) return true;
  const t = Date.parse(verifiedAt);
  return Number.isNaN(t) || now - t <= maxMs;
}

export function createPaidMoments(opts: { remember?: number } = {}) {
  const remember = opts.remember ?? 100;
  const queue: PaidInfo[] = [];
  const seen: string[] = [];
  const listeners = new Set<() => void>();
  let current: PaidInfo | null = null;

  const changed = () => {
    for (const l of listeners) l();
  };

  return {
    /**
     * Pone el aviso en cola. Cada cobro se muestra una sola vez (el evento y el
     * push del mismo pago no se repiten); un toque de push sí gana si el evento
     * todavía no se mostró.
     */
    show(info: PaidInfo): boolean {
      if (seen.includes(info.chargeId)) return false;
      seen.push(info.chargeId);
      if (seen.length > remember) seen.shift();
      if (current) queue.push(info);
      else current = info;
      changed();
      return true;
    },

    /** Cierra el aviso y pasa al siguiente, si hay. */
    dismiss(): void {
      if (!current) return;
      current = queue.shift() ?? null;
      changed();
    },

    /** Sesión terminada: nada pendiente. */
    clear(): void {
      current = null;
      queue.length = 0;
      changed();
    },

    /** ¿Ya se mostró (o se está mostrando) este cobro? */
    has: (chargeId: string): boolean => seen.includes(chargeId),
    get: (): PaidInfo | null => current,
    waiting: (): number => queue.length,

    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export type PaidMoments = ReturnType<typeof createPaidMoments>;
