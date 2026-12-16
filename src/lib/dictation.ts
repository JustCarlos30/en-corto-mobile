// Dictado al chat: lo que se reconoce se pega al texto que ya había y se manda
// cuando deja de hablar. El micrófono abre una ventana de escucha: se queda
// oyendo aunque haga pausas y se cierra sola tras unos segundos de silencio.
// Aquí solo la lógica pura.

/** Silencio, después de haber dicho algo, que cierra la ventana y lo manda. */
export const SILENCE_MS = 4000;
/** Si abre el micrófono y no dice nada, cuánto espera antes de cerrarlo. */
export const NO_SPEECH_MS = 8000;

/** Cuánto silencio se tolera ahora: más al principio, menos ya hablando. */
export const listenWindow = (heardSomething: boolean) =>
  heardSomething ? SILENCE_MS : NO_SPEECH_MS;

/**
 * Escucha continua (no se corta en la primera pausa): Android 13+ (API 33),
 * iOS y web. En Android anterior el teléfono decide cuándo terminó.
 */
export const canListenContinuously = (os: string, version: number | string) =>
  os !== "android" || Number(version) >= 33;

/** El texto del cuadro mientras dicta: lo que ya tenía + lo que va diciendo. */
export function withDictation(base: string, heard: string): string {
  const b = base.replace(/\s+$/, "");
  const h = heard.trim();
  if (!h) return base;
  if (!b) return h.charAt(0).toUpperCase() + h.slice(1);
  return `${b} ${h}`;
}

/** Qué decirle cuando el dictado no funciona. null = no decir nada. */
export function dictationProblem(code: string): string | null {
  switch (code) {
    case "aborted":
    case "no-speech":
    case "speech-timeout":
      return null;
    case "not-allowed":
      return "Sin permiso del micrófono. Actívalo en los ajustes del teléfono para dictar.";
    case "service-not-allowed":
    case "language-not-supported":
      return "Este teléfono no tiene el dictado en español. Puedes escribir.";
    case "network":
      return "El dictado necesita internet. Revisa tu conexión.";
    case "busy":
      return "El micrófono está ocupado. Intenta otra vez.";
    default:
      return "No pude escucharte. Intenta otra vez o escribe.";
  }
}

/**
 * ¿Se manda solo al terminar el dictado? Sí cuando dejó de hablar y se oyó
 * algo; no si ella paró el micrófono a mano (quiere revisarlo) ni si no se
 * oyó nada.
 */
export function shouldAutoSend(heard: string, stoppedByHand: boolean): boolean {
  return !stoppedByHand && heard.trim().length > 0;
}
