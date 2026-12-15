// Texto de un mensaje del equipo en el chat. El servidor guardaba, tras la
// respuesta, restos de WhatsApp: «👉 ¿Lo hago? Responde *Sí* o *No*…» y «Para
// elegir solo algunos: «Aprobar 1 3»». La app ya muestra el plan como tarjeta
// con botones, así que esas líneas se quitan; y el `*negrita*` de WhatsApp se
// muestra en negrita. Funciona igual con el texto viejo y con el nuevo.

export interface TextPart {
  text: string;
  bold: boolean;
}

const INSTRUCTION = /^\s*(?:👉|Para elegir solo algunos)/u;

/** Quita las líneas de instrucción de WhatsApp (y los huecos que dejan). */
export function stripPlanInstructions(text: string): string {
  if (!text.includes("👉") && !text.includes("Para elegir solo algunos"))
    return text;
  const kept = text.split("\n").filter((l) => !INSTRUCTION.test(l));
  return kept
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// `*algo*` con texto pegado a los asteriscos, en una sola línea.
const BOLD = /\*(?=\S)([^*\n]*?\S)\*/g;

/** Parte el texto en tramos; lo que va entre asteriscos queda en negrita. */
export function boldParts(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let last = 0;
  for (const m of text.matchAll(BOLD)) {
    const at = m.index ?? 0;
    if (at > last) parts.push({ text: text.slice(last, at), bold: false });
    parts.push({ text: m[1] as string, bold: true });
    last = at + m[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last), bold: false });
  return parts;
}

/** Lo que se dibuja en la burbuja del equipo. */
export function assistantParts(text: string): TextPart[] {
  return boldParts(stripPlanInstructions(text));
}
