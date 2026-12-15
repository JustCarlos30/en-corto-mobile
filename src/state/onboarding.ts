// La bienvenida (cuenta bancaria y calendario) se ofrece una vez, justo después
// del alta, y solo mientras la app siga abierta: es opcional y todo lo que hay
// ahí también está en Ajustes. Por eso basta una bandera en memoria.
import { useSyncExternalStore } from "react";

let pending = false;
const listeners = new Set<() => void>();
const emit = () => {
  for (const l of listeners) l();
};

export const onboarding = {
  /** Acaba de confirmarse el alta: ofrecer los dos pasos. */
  offer() {
    pending = true;
    emit();
  },
  finish() {
    pending = false;
    emit();
  },
  isPending: () => pending,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  },
};

export function useOnboardingPending(): boolean {
  return useSyncExternalStore(
    onboarding.subscribe,
    onboarding.isPending,
    onboarding.isPending,
  );
}
