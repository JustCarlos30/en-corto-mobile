// Lo que el equipo está haciendo en esta sesión y no vive en la API como
// lista: qué mensaje está contestando y si el banco acaba de confirmar un
// pago. Lo escriben el chat y los eventos; lo leen el encabezado del chat y
// «Actividad del equipo».
import { createStore, useStore } from "./store";

export interface TeamLive {
  /** El mensaje de ella que se está contestando. */
  answering: { text: string; at: string } | null;
  /** Cuándo cayó el último pago en esta sesión (ms del reloj del teléfono). */
  paidAt: number | null;
}

export const teamLive = createStore<TeamLive>({
  answering: null,
  paidAt: null,
});

export function useTeamLive(): TeamLive {
  return useStore(teamLive);
}

export function setAnswering(a: TeamLive["answering"]) {
  teamLive.set((p) =>
    p.answering?.at === a?.at && p.answering?.text === a?.text
      ? p
      : { ...p, answering: a },
  );
}
