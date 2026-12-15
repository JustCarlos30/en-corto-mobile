// Estado del registro de avisos push en este teléfono. Puro (se prueba en Node):
// `src/push.ts` junta los datos del sistema y aquí se decide qué decirle a la usuaria.

export type PushState = "checking" | "active" | "denied" | "unavailable";

export interface PushStatus {
  state: PushState;
  /** Frase corta para Ajustes. */
  label: string;
  /** Por qué, o qué hacer. */
  detail: string;
}

export interface PushFacts {
  /** `web` y simuladores no tienen token de Expo. */
  supported: boolean;
  /** Modo demo: los avisos son locales, no hay servidor que los mande. */
  mock: boolean;
  /** El permiso de notificaciones del sistema. */
  granted: boolean;
  projectId: string | undefined;
  /** El token se obtuvo y el servidor lo registró. */
  registered: boolean;
  /** Mensaje si falló pedir el token o registrarlo. */
  failure?: string;
}

export const PUSH_CHECKING: PushStatus = {
  state: "checking",
  label: "Avisos en este teléfono: revisando…",
  detail: "",
};

export function resolvePushStatus(f: PushFacts): PushStatus {
  if (!f.supported)
    return {
      state: "unavailable",
      label: "Avisos en este teléfono: no disponible en esta instalación",
      detail:
        "Solo funcionan en un teléfono con la app instalada, no en la web.",
    };
  if (!f.granted)
    return {
      state: "denied",
      label: "Avisos en este teléfono: sin permiso",
      detail:
        "Activa las notificaciones de En Corto en los ajustes del teléfono para enterarte cuando te paguen.",
    };
  if (f.mock)
    return {
      state: "unavailable",
      label: "Avisos en este teléfono: no disponible en esta instalación",
      detail:
        "Modo demo: los avisos son simulados y no llegan con la app cerrada.",
    };
  if (!f.projectId)
    return {
      state: "unavailable",
      label: "Avisos en este teléfono: no disponible en esta instalación",
      detail:
        "Esta versión de la app no se armó con avisos (falta el proyecto de EAS). Instala la versión de prueba o de producción.",
    };
  if (!f.registered)
    return {
      state: "unavailable",
      label: "Avisos en este teléfono: no disponible en esta instalación",
      detail:
        f.failure ?? "No se pudo registrar este teléfono. Reintenta más tarde.",
    };
  return {
    state: "active",
    label: "Avisos en este teléfono: activados",
    detail: "",
  };
}
