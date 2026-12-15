// «Primeros pasos» compartido entre el chat y el menú de la izquierda: lo que
// se guarda en el teléfono (cerrada, plegada, ya vio «Listo») por cuenta, y si
// falta algo (lo calcula el chat con datos del servidor; el menú solo lo lee).
import {
  DEFAULT_PREFS,
  type FirstStepsPrefs,
  parsePrefs,
  prefsKey,
} from "../lib/first-steps";
import { localStore } from "./local";
import { createStore, useStore } from "./store";

/** null mientras no se lee lo guardado de esta cuenta. */
const prefs = createStore<FirstStepsPrefs | null>(null);
/** ¿Se sabe que falta algún paso? (el menú muestra «Primeros pasos»). */
const pending = createStore(false);
let owner: string | null = null;

/** Lee lo guardado de esta cuenta (una vez por cuenta). */
export async function loadFirstStepsPrefs(operatorId: string): Promise<void> {
  if (owner === operatorId) return;
  owner = operatorId;
  prefs.set(null);
  const saved = parsePrefs(await localStore.get(prefsKey(operatorId)));
  if (owner === operatorId) prefs.set(saved);
}

export function updateFirstStepsPrefs(patch: Partial<FirstStepsPrefs>): void {
  const next = { ...(prefs.get() ?? DEFAULT_PREFS), ...patch };
  prefs.set(next);
  if (owner) void localStore.set(prefsKey(owner), JSON.stringify(next));
}

/** Desde el menú: la vuelve a mostrar abierta. */
export function reopenFirstSteps(): void {
  updateFirstStepsPrefs({ dismissed: false, collapsed: false });
}

export const setFirstStepsPending = (v: boolean) => pending.set(v);

export function useFirstStepsPrefs(): FirstStepsPrefs | null {
  return useStore(prefs);
}

export function useFirstStepsPending(): boolean {
  return useStore(pending);
}
