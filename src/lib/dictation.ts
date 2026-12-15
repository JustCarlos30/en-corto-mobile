// Dictado al chat: lo que se reconoce se pega al texto que ya había y ella lo
// se manda cuando deja de hablar. Aquí solo la lógica pura.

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
