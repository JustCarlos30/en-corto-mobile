// Lógica pura del alma del equipo: validación, comparación y los textos de
// ejemplo. Nada de esto toca la red ni React.
import {
  SOUL_DEFAULTS,
  SOUL_LIMITS,
  type Soul,
  type SoulInput,
  type SoulTreatment,
  type SoulVoice,
} from "../api/soul";

export const VOICES: { value: SoulVoice; label: string }[] = [
  { value: "cercana", label: "Cercana" },
  { value: "formal", label: "Formal" },
  { value: "directa", label: "Directa" },
];

export const TREATMENTS: { value: SoulTreatment; label: string }[] = [
  { value: "tu", label: "Tú" },
  { value: "usted", label: "Usted" },
];

/** Ejemplos de la pantalla: nombre y cita inventados, rotulados «Ejemplo». */
const PATIENT = "Ana";

const SAMPLES: Record<SoulVoice, Record<SoulTreatment, string>> = {
  cercana: {
    tu: `¡Hola, ${PATIENT}! Te espero mañana a las 5 pm. Si algo se complica, avísame y lo movemos.`,
    usted: `¡Hola, ${PATIENT}! La espero mañana a las 5 pm. Si algo se le complica, avíseme y lo movemos.`,
  },
  formal: {
    tu: `Buenas tardes, ${PATIENT}. Tu cita es mañana a las 5:00 pm. Si necesitas cambiarla, responde a este mensaje.`,
    usted: `Buenas tardes, ${PATIENT}. Su cita es mañana a las 5:00 pm. Si necesita cambiarla, responda a este mensaje.`,
  },
  directa: {
    tu: `${PATIENT}, tu cita es mañana a las 5:00 pm. ¿Confirmas?`,
    usted: `${PATIENT}, su cita es mañana a las 5:00 pm. ¿Confirma?`,
  },
};

/** Mensaje de ejemplo al paciente según voz y trato. */
export function previewMessage(
  voice: SoulVoice,
  treatment: SoulTreatment,
): string {
  return SAMPLES[voice][treatment];
}

/** Frase corta con que sonaría cada voz (para elegirla). */
const VOICE_HINT: Record<SoulVoice, Record<SoulTreatment, string>> = {
  cercana: {
    tu: "«¡Hola, Ana! ¿Cómo vas? Te espero mañana.»",
    usted: "«¡Hola, Ana! ¿Cómo ha estado? La espero mañana.»",
  },
  formal: {
    tu: "«Buenas tardes, Ana. Te confirmo tu cita de mañana.»",
    usted: "«Buenas tardes, Ana. Le confirmo su cita de mañana.»",
  },
  directa: {
    tu: "«Ana, tu cita es mañana a las 5. ¿Confirmas?»",
    usted: "«Ana, su cita es mañana a las 5. ¿Confirma?»",
  },
};

export function voiceHint(voice: SoulVoice, treatment: SoulTreatment): string {
  return VOICE_HINT[voice][treatment];
}

/** Quita espacios sobrantes; las reglas quedan una por línea, sin líneas vacías. */
export function normalizeSoul(input: SoulInput): SoulInput {
  return {
    voice: input.voice,
    treatment: input.treatment,
    introduction: input.introduction.trim(),
    rules: input.rules
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .join("\n"),
  };
}

export interface SoulErrors {
  introduction?: string;
  rules?: string;
}

export function validateSoul(
  input: SoulInput,
): { ok: true; value: SoulInput } | { ok: false; errors: SoulErrors } {
  const value = normalizeSoul(input);
  const errors: SoulErrors = {};
  if (value.introduction.length > SOUL_LIMITS.introduction)
    errors.introduction = `Máximo ${SOUL_LIMITS.introduction} letras; llevas ${value.introduction.length}.`;
  if (value.rules.length > SOUL_LIMITS.rules)
    errors.rules = `Máximo ${SOUL_LIMITS.rules} letras; llevas ${value.rules.length}.`;
  return Object.keys(errors).length
    ? { ok: false, errors }
    : { ok: true, value };
}

/** ¿El formulario difiere de lo guardado? (ignora espacios y líneas vacías) */
export function soulChanged(form: SoulInput, saved: SoulInput): boolean {
  const a = normalizeSoul(form);
  const b = normalizeSoul(saved);
  return (
    a.voice !== b.voice ||
    a.treatment !== b.treatment ||
    a.introduction !== b.introduction ||
    a.rules !== b.rules
  );
}

export function soulToForm(s: Soul | SoulInput | undefined): SoulInput {
  const x = s ?? SOUL_DEFAULTS;
  return {
    voice: x.voice,
    treatment: x.treatment,
    introduction: x.introduction,
    rules: x.rules,
  };
}

/** Las reglas como lista (para mostrarlas o contarlas). */
export function rulesList(rules: string): string[] {
  return normalizeSoul({ ...SOUL_DEFAULTS, rules })
    .rules.split("\n")
    .filter(Boolean);
}
