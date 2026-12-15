// El alta como plática con tu equipo: En Corto se presenta, explica qué hace y
// pide los datos del consultorio uno por uno; El Banco pide la CLABE. Por
// dentro es el mismo formulario de siempre (lib/profile.ts): la misma
// validación campo por campo (CLABE con dígito de control) y el mismo
// PUT /signup/draft → POST /signup/confirm. Aquí solo vive la lógica pura.
import type { AgentId } from "./agents";
import { normalizeClabe } from "./clabe";
import {
  emptyProfileForm,
  type ProfileForm,
  validateProfileForm,
} from "./profile";

export type FieldStep = keyof ProfileForm;
export type ChatStep = FieldStep | "summary";

export const FIELD_STEPS: readonly FieldStep[] = [
  "name",
  "clinic",
  "specialty",
  "price",
  "deposit",
  "clabe",
  "holder",
];

export interface StepSpec {
  field: FieldStep;
  agent: AgentId;
  placeholder: string;
  /** Se puede saltar (queda vacío). */
  optional?: { skipLabel: string };
  keyboard?: "default" | "decimal-pad" | "number-pad";
  maxLength?: number;
  autoComplete?: "name" | "off";
}

export const STEP_SPECS: Record<FieldStep, StepSpec> = {
  name: {
    field: "name",
    agent: "en-corto",
    placeholder: "Tu nombre, ej. Mariana Lozano",
    autoComplete: "name",
    maxLength: 60,
  },
  clinic: {
    field: "clinic",
    agent: "en-corto",
    placeholder: "Ej. Nutrición Lozano",
    maxLength: 60,
  },
  specialty: {
    field: "specialty",
    agent: "quien",
    placeholder: "Ej. Nutrición",
    optional: { skipLabel: "Prefiero no decirlo" },
    maxLength: 40,
  },
  price: {
    field: "price",
    agent: "en-corto",
    placeholder: "Ej. 550",
    keyboard: "decimal-pad",
  },
  deposit: {
    field: "deposit",
    agent: "en-corto",
    placeholder: "Ej. 200",
    keyboard: "decimal-pad",
    optional: { skipLabel: "No pido anticipo" },
  },
  clabe: {
    field: "clabe",
    agent: "banco",
    placeholder: "18 dígitos",
    keyboard: "number-pad",
    maxLength: 24,
    autoComplete: "off",
  },
  holder: {
    field: "holder",
    agent: "banco",
    placeholder: "Como aparece en el banco",
    maxLength: 80,
  },
};

export interface ChatMessageLine {
  key: string;
  /** Un agente, o «tú» (la profesional). */
  from: AgentId | "tu";
  text: string;
  /** Un mensaje especial que se pinta como tarjeta (el equipo). */
  card?: "team";
}

export interface OnboardingContext {
  /** La CLABE guardada en un borrador anterior (enmascarada). */
  savedClabe?: string;
}

/** «Mariana Lozano» → «Mariana». */
export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? "";
}

/** La pregunta de cada paso, con lo que ya dijo. */
export function question(
  field: FieldStep,
  form: ProfileForm,
  ctx: OnboardingContext = {},
): string {
  switch (field) {
    case "name":
      return "Para empezar, armemos tu cuenta. ¿Cómo te llamas?";
    case "clinic":
      return `Mucho gusto, ${firstName(form.name)}. ¿Cómo se llama tu consultorio?`;
    case "specialty":
      return "¿Cuál es tu especialidad? Me ayuda a saber de qué hablan tus pacientes. Si prefieres, sáltalo.";
    case "price":
      return "¿Cuánto cobras por consulta? En pesos.";
    case "deposit":
      return "¿Pides anticipo para apartar la cita? Escribe cuánto, o sáltalo si no.";
    case "clabe":
      return ctx.savedClabe
        ? `Ahora tu cuenta. Ya tenía guardada la CLABE ${ctx.savedClabe}; por seguridad vuelve a escribirla completa.`
        : "Ahora tu cuenta para cobrar con CoDi. ¿Cuál es tu CLABE? Son 18 dígitos; reviso el dígito de control antes de guardar.";
    case "holder":
      return "¿A nombre de quién está la cuenta? Como aparece en el banco.";
  }
}

/** Lo que ella contestó, como se ve en su burbuja (la CLABE, enmascarada). */
export function answerText(field: FieldStep, form: ProfileForm): string {
  const v = form[field].trim();
  if (field === "specialty" && !v) return "Prefiero no decirlo";
  if (field === "deposit" && !v) return "No pido anticipo";
  if (field === "price" || field === "deposit")
    return `$${v.replace(/^\$/, "")}`;
  if (field === "clabe") {
    const d = normalizeClabe(v);
    return `•••• ${d.slice(-4)}`;
  }
  return v;
}

/**
 * El error de un solo campo con la validación de siempre (validateProfileForm
 * con la CLABE obligatoria). null si está bien.
 */
export function fieldError(field: FieldStep, value: string): string | null {
  const r = validateProfileForm(
    { ...emptyProfileForm, [field]: value },
    { clabeRequired: true },
  );
  if (r.ok) return null;
  return r.errors[field] ?? null;
}

export function nextStep(step: ChatStep): ChatStep {
  if (step === "summary") return "summary";
  const i = FIELD_STEPS.indexOf(step);
  return FIELD_STEPS[i + 1] ?? "summary";
}

/** El primer paso que falta (para retomar un borrador guardado). */
export function firstMissing(form: ProfileForm): ChatStep {
  for (const f of FIELD_STEPS) {
    if (STEP_SPECS[f].optional) continue;
    if (fieldError(f, form[f])) return f;
  }
  return "summary";
}

export const INTRO: readonly ChatMessageLine[] = [
  {
    key: "intro-1",
    from: "en-corto",
    text: "¡Hola! Soy En Corto. Junto con mi equipo te ayudo a cobrar tus consultas con CoDi y a que tus pacientes lleguen y paguen a tiempo.",
  },
  {
    key: "intro-2",
    from: "en-corto",
    text: "Te proponemos cosas —cobros, recordatorios, cambios de cita— y nada se hace hasta que tú lo apruebas. Cuando el banco confirma un pago, te aviso: «¡Ya cayó!».",
  },
  {
    key: "intro-team",
    from: "en-corto",
    text: "Este es tu equipo:",
    card: "team",
  },
  {
    key: "intro-3",
    from: "en-corto",
    text: "Tus pacientes no instalan nada: a ellos les escribimos por WhatsApp. Tú lo ves todo aquí, en este chat.",
  },
];

/**
 * La plática hasta el paso actual: la presentación, y por cada campo ya
 * contestado la pregunta y su respuesta. Al final, la pregunta del paso actual.
 */
export function transcript(
  step: ChatStep,
  form: ProfileForm,
  ctx: OnboardingContext = {},
): ChatMessageLine[] {
  const out: ChatMessageLine[] = [...INTRO];
  const upto =
    step === "summary" ? FIELD_STEPS.length : FIELD_STEPS.indexOf(step);
  for (let i = 0; i < upto; i++) {
    const f = FIELD_STEPS[i] as FieldStep;
    out.push({
      key: `q-${f}`,
      from: STEP_SPECS[f].agent,
      text: question(f, form, ctx),
    });
    out.push({ key: `a-${f}`, from: "tu", text: answerText(f, form) });
  }
  if (step === "summary")
    out.push({
      key: "q-summary",
      from: "en-corto",
      text: "¡Listo! Revisa que todo esté bien. Al confirmar se activa tu cuenta y El Banco registra tu CLABE.",
    });
  else
    out.push({
      key: `q-${step}`,
      from: STEP_SPECS[step].agent,
      text: question(step, form, ctx),
    });
  return out;
}
