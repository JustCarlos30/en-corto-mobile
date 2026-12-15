// Qué hace el botón «atrás» del sistema (Android) en las pantallas de varios
// pasos que viven en una sola ruta (alta, presentación). Lógica pura: la
// pantalla solo ejecuta la decisión. Regla: nunca atrapar. Donde no hay paso
// anterior se devuelve «default» y Android sale de la app como siempre.
import { previousScreen, type Screen } from "./signup-steps";

export type BackDecision<T> =
  | { kind: "default" }
  /** Se atiende el evento sin hacer nada (hay una petición en curso). */
  | { kind: "consume" }
  | { kind: "goto"; to: T; back: true };

export interface AltaBackState {
  screen: Screen;
  fromReview: boolean;
  /** Leyendo el borrador al abrir. */
  loading: boolean;
  /** Mandando el alta (PUT + confirm). */
  busy: boolean;
  /** La lectura del borrador falló: no hay pasos que mostrar. */
  loadError: boolean;
}

/** Mismo destino que la flecha de la pantalla (`previousScreen`). */
export function altaBack(s: AltaBackState): BackDecision<Screen> {
  // Sin red al abrir no hay pasos: que el sistema decida (sale de la app).
  if (s.loadError) return { kind: "default" };
  // A medio envío o leyendo: no se navega, tampoco se sale.
  if (s.loading || s.busy) return { kind: "consume" };
  const to = previousScreen(s.screen, s.fromReview);
  return to ? { kind: "goto", to, back: true } : { kind: "default" };
}

/** Presentación: de la pantalla N a la N−1; en la primera, el sistema. */
export function introBack(i: number): BackDecision<number> {
  return i > 0 ? { kind: "goto", to: i - 1, back: true } : { kind: "default" };
}
