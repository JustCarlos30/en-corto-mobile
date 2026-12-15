// La bienvenida después del alta, una sola vez por cuenta, en dos fases
// («Conecta tus herramientas» y «Listo»). La marca y la fase se guardan en el
// teléfono (lib/welcome.ts): sobreviven a cerrar la app y a la vuelta de Google.
import { useSyncExternalStore } from "react";
import { createWelcome, type WelcomePhase } from "../lib/welcome";
import { localStore } from "./local";

export const onboarding = createWelcome(localStore);

const isPending = () => onboarding.pending() !== null;
const phase = () => onboarding.phase();

export function useOnboardingPending(): boolean {
  return useSyncExternalStore(onboarding.subscribe, isPending, isPending);
}

export function useWelcomePhase(): WelcomePhase {
  return useSyncExternalStore(onboarding.subscribe, phase, phase);
}
