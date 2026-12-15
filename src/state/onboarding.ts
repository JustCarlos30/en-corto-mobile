// La bienvenida («Listo») después del alta, una sola vez por cuenta. La marca
// se guarda en el teléfono (lib/welcome.ts): sobrevive a cerrar la app.
import { useSyncExternalStore } from "react";
import { createWelcome } from "../lib/welcome";
import { localStore } from "./local";

export const onboarding = createWelcome(localStore);

const isPending = () => onboarding.pending() !== null;

export function useOnboardingPending(): boolean {
  return useSyncExternalStore(onboarding.subscribe, isPending, isPending);
}
