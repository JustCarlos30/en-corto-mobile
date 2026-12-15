// La bienvenida («Listo») se muestra una sola vez por cuenta, justo después
// del alta. La marca vive en el teléfono por operatorId (no en memoria), así
// que sobrevive a cerrar la app: si la cierra antes de verla, la ve al volver;
// si ya la vio, no se repite. Lógica pura con el almacén inyectado.

export interface KeyValueStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

export const WELCOME_PENDING_KEY = "en-corto.bienvenida.pendiente";
export const welcomeSeenKey = (operatorId: string) =>
  `en-corto.bienvenida.vista.${operatorId.replace(/[^\w.-]/g, "_")}`;

export interface Welcome {
  /** La cuenta que tiene la bienvenida por ver, o null. */
  pending(): string | null;
  /** Lee la marca guardada (al abrir la app). */
  load(): Promise<void>;
  /** Acaba de confirmarse el alta de esta cuenta. */
  offer(operatorId: string): Promise<void>;
  /** Ya la vio (o la dejó): no se vuelve a mostrar a esta cuenta. */
  finish(): Promise<void>;
  subscribe(l: () => void): () => void;
}

export function createWelcome(store: KeyValueStore): Welcome {
  let current: string | null = null;
  const listeners = new Set<() => void>();
  const set = (v: string | null) => {
    if (v === current) return;
    current = v;
    for (const l of listeners) l();
  };
  return {
    pending: () => current,
    async load() {
      const id = await store.get(WELCOME_PENDING_KEY);
      if (!id) return;
      if (await store.get(welcomeSeenKey(id))) {
        await store.remove(WELCOME_PENDING_KEY);
        return;
      }
      set(id);
    },
    async offer(operatorId) {
      if (await store.get(welcomeSeenKey(operatorId))) return;
      await store.set(WELCOME_PENDING_KEY, operatorId);
      set(operatorId);
    },
    async finish() {
      const id = current ?? (await store.get(WELCOME_PENDING_KEY));
      set(null);
      if (id) await store.set(welcomeSeenKey(id), "1");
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
