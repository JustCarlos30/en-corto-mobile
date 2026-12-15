// La bienvenida se muestra una sola vez por cuenta, justo después del alta, en
// dos fases de la misma ruta: «Conecta tus herramientas» (opcional) y «Listo».
// La marca y la fase viven en el teléfono por operatorId (no en memoria), así
// que sobreviven a cerrar la app y a la vuelta de Google: si la cierra antes de
// verla, la ve al volver en la fase donde iba; si ya la vio, no se repite.
// Lógica pura con el almacén inyectado.

export interface KeyValueStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

export type WelcomePhase = "herramientas" | "listo";

export const WELCOME_PENDING_KEY = "en-corto.bienvenida.pendiente";
const safe = (operatorId: string) => operatorId.replace(/[^\w.-]/g, "_");
export const welcomeSeenKey = (operatorId: string) =>
  `en-corto.bienvenida.vista.${safe(operatorId)}`;
export const welcomePhaseKey = (operatorId: string) =>
  `en-corto.bienvenida.fase.${safe(operatorId)}`;

export interface Welcome {
  /** La cuenta que tiene la bienvenida por ver, o null. */
  pending(): string | null;
  /** En qué fase va: primero «Conecta tus herramientas», luego «Listo». */
  phase(): WelcomePhase;
  /** Lee la marca guardada (al abrir la app). */
  load(): Promise<void>;
  /** Acaba de confirmarse el alta de esta cuenta. */
  offer(operatorId: string): Promise<void>;
  /** Dejó «Conecta tus herramientas» («Continuar» o «Lo hago después»). */
  toListo(): Promise<void>;
  /** Ya la vio (o la dejó): no se vuelve a mostrar a esta cuenta. */
  finish(): Promise<void>;
  subscribe(l: () => void): () => void;
}

export function createWelcome(store: KeyValueStore): Welcome {
  let current: string | null = null;
  let phase: WelcomePhase = "herramientas";
  const listeners = new Set<() => void>();
  const set = (v: string | null, p: WelcomePhase) => {
    if (v === current && p === phase) return;
    current = v;
    phase = p;
    for (const l of listeners) l();
  };
  return {
    pending: () => current,
    phase: () => phase,
    async load() {
      const id = await store.get(WELCOME_PENDING_KEY);
      if (!id) return;
      if (await store.get(welcomeSeenKey(id))) {
        await store.remove(WELCOME_PENDING_KEY);
        await store.remove(welcomePhaseKey(id));
        return;
      }
      const saved = await store.get(welcomePhaseKey(id));
      set(id, saved === "listo" ? "listo" : "herramientas");
    },
    async offer(operatorId) {
      if (await store.get(welcomeSeenKey(operatorId))) return;
      await store.set(WELCOME_PENDING_KEY, operatorId);
      await store.remove(welcomePhaseKey(operatorId));
      set(operatorId, "herramientas");
    },
    async toListo() {
      const id = current ?? (await store.get(WELCOME_PENDING_KEY));
      if (!id) return;
      await store.set(welcomePhaseKey(id), "listo");
      set(id, "listo");
    },
    async finish() {
      const id = current ?? (await store.get(WELCOME_PENDING_KEY));
      set(null, "herramientas");
      if (id) {
        await store.set(welcomeSeenKey(id), "1");
        await store.remove(welcomePhaseKey(id));
      }
      await store.remove(WELCOME_PENDING_KEY);
    },
    subscribe(l) {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
  };
}

/**
 * A dónde lleva `encorto://conexion` si el sistema abre esa ruta (Android la
 * entrega también al router; en web, una recarga en esa dirección): a la
 * bienvenida mientras esté pendiente, para que la vuelta de Google caiga en
 * «Conecta tus herramientas» y no en Conectores ni en el chat.
 */
export function connectReturnRoute(
  pending: boolean,
): "/bienvenida" | "/conectores" {
  return pending ? "/bienvenida" : "/conectores";
}
