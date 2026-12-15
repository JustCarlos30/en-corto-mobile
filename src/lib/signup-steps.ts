// El alta, un paso por pantalla: nombre, consultorio, precio, CLABE y titular,
// y al final la revisión. Por dentro es el mismo formulario de siempre
// (lib/profile.ts): la misma validación por campo (CLABE con dígito de control)
// y el mismo PUT /signup/draft → POST /signup/confirm. Aquí solo vive la lógica
// pura; la pantalla es app/alta.tsx.
import { normalizeClabe } from "./clabe";
import { formatMoney, parsePesos } from "./format";
import {
  emptyProfileForm,
  type ProfileForm,
  validateProfileForm,
} from "./profile";

export type StepId = "name" | "clinic" | "price" | "clabe" | "holder";
export type Screen = StepId | "review";

export const STEPS: readonly StepId[] = [
  "name",
  "clinic",
  "price",
  "clabe",
  "holder",
];

export const TOTAL_STEPS = STEPS.length;

/** Lo que se pide en el alta. Anticipo y especialidad se editan después. */
export interface SignupForm {
  name: string;
  clinic: string;
  price: string;
  /** Solo dígitos. Nunca se guarda en el teléfono. */
  clabe: string;
  holder: string;
  /** La cuenta es de otra persona (se escribe el titular a mano). */
  holderOther: boolean;
}

export const emptySignupForm: SignupForm = {
  name: "",
  clinic: "",
  price: "",
  clabe: "",
  holder: "",
  holderOther: false,
};

export interface StepCopy {
  title: string;
  placeholder: string;
  /** La única línea de apoyo del paso (si tiene). */
  support?: string;
}

export const STEP_COPY: Record<StepId, StepCopy> = {
  name: {
    title: "¿Cómo te llamas?",
    placeholder: "Mariana Lozano",
    support: "Son 5 pasos. Ten a la mano tu CLABE.",
  },
  clinic: {
    title: "¿Cómo se llama tu consultorio?",
    placeholder: "Nutrición Lozano",
  },
  price: {
    title: "¿Cuánto cobras por consulta?",
    placeholder: "",
    support: "El anticipo lo agregas después en Ajustes.",
  },
  clabe: {
    title: "Tu CLABE",
    placeholder: "18 dígitos",
    support: "Ahí te llega lo que cobras.",
  },
  holder: {
    title: "¿La cuenta está a tu nombre?",
    placeholder: "Nombre del titular, como aparece en el banco",
  },
};

export const REVIEW_COPY = {
  title: "Revisa y activa",
  change: "Cambiar",
  submit: "Activar mi cuenta",
  note: "Nada se cobra sin tu aprobación.",
} as const;

export const NAV_COPY = {
  back: "Atrás",
  exit: "Salir",
  next: "Continuar",
  exitTitle: "¿Salir del alta? Guardamos lo que llevas.",
  exitConfirm: "Salir",
  exitCancel: "Seguir",
  progress: "Avance del alta",
} as const;

/** Nombre accesible de «Cambiar» en la revisión: «Cambiar nombre». */
export function changeLabel(rowLabel: string): string {
  // Las siglas se quedan como son: «Cambiar CLABE».
  const word =
    rowLabel === rowLabel.toUpperCase() ? rowLabel : rowLabel.toLowerCase();
  return `${REVIEW_COPY.change} ${word}`;
}

/** La línea de apoyo del paso de la CLABE, si ya había una guardada. */
export function clabeSupport(savedClabe?: string | null): string {
  return savedClabe
    ? `Ya teníamos ${savedClabe}. Escríbela completa otra vez.`
    : (STEP_COPY.clabe.support as string);
}

/** «Sí, a nombre de Mariana Lozano». */
export function holderSelfLabel(name: string): string {
  return `Sí, a nombre de ${name.trim()}`;
}
export const HOLDER_OTHER_LABEL = "No, es de otra persona";

/** «Mariana Lozano» → «Mariana». */
export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? "";
}

/** «1 de 5». */
export function stepCount(step: StepId): string {
  return `${STEPS.indexOf(step) + 1} de ${TOTAL_STEPS}`;
}

/** Avance de 0 a 1 para la barra de arriba (la revisión es 1). */
export function progress(screen: Screen): number {
  if (screen === "review") return 1;
  return (STEPS.indexOf(screen) + 1) / TOTAL_STEPS;
}

/** El titular que se manda: su nombre, o el que escribió si es de otra persona. */
export function holderOf(form: SignupForm): string {
  return (form.holderOther ? form.holder : form.name).trim();
}

/** El formulario de siempre (lib/profile), con anticipo 0 y sin especialidad. */
export function toProfileForm(form: SignupForm): ProfileForm {
  return {
    ...emptyProfileForm,
    name: form.name,
    clinic: form.clinic,
    price: form.price,
    deposit: "",
    specialty: "",
    clabe: form.clabe,
    holder: holderOf(form),
  };
}

/** El error de un paso con la validación de siempre. null si está bien. */
export function stepError(step: StepId, form: SignupForm): string | null {
  const field = step === "holder" ? "holder" : step;
  const r = validateProfileForm(toProfileForm(form), { clabeRequired: true });
  if (r.ok) return null;
  return r.errors[field] ?? null;
}

/** El primer paso que falta (para retomar), o la revisión si no falta nada. */
export function firstMissing(form: SignupForm): Screen {
  for (const s of STEPS) if (stepError(s, form)) return s;
  return "review";
}

/** A dónde lleva «Continuar»: al siguiente, o de vuelta a la revisión. */
export function nextScreen(step: StepId, backToReview: boolean): Screen {
  if (backToReview) return "review";
  return STEPS[STEPS.indexOf(step) + 1] ?? "review";
}

/** A dónde lleva «←». En el paso 1 no hay atrás (null). */
export function previousScreen(
  screen: Screen,
  backToReview: boolean,
): Screen | null {
  if (screen === "review") return "holder";
  if (backToReview) return "review";
  const i = STEPS.indexOf(screen);
  return i > 0 ? (STEPS[i - 1] as StepId) : null;
}

/** Solo dígitos, hasta 18. */
export function clabeDigits(input: string): string {
  return normalizeClabe(input).replace(/\D/g, "").slice(0, 18);
}

/** «12 de 18». */
export function clabeCounter(digits: string): string {
  return `${clabeDigits(digits).length} de 18`;
}

/** «•••• 7198». */
export function maskClabe(digits: string): string {
  return `•••• ${clabeDigits(digits).slice(-4)}`;
}

export interface ReviewRow {
  step: StepId;
  label: string;
  value: string;
}

export function reviewRows(
  form: SignupForm,
  savedClabe?: string | null,
): ReviewRow[] {
  const price = parsePesos(form.price);
  return [
    { step: "name", label: "Nombre", value: form.name.trim() },
    { step: "clinic", label: "Consultorio", value: form.clinic.trim() },
    {
      step: "price",
      label: "Consulta",
      value: price === null ? form.price : formatMoney(price),
    },
    {
      step: "clabe",
      label: "CLABE",
      value: form.clabe ? maskClabe(form.clabe) : (savedClabe ?? ""),
    },
    { step: "holder", label: "Titular", value: holderOf(form) },
  ];
}

// --- Avance guardado en el teléfono (todo menos la CLABE completa) ----------

export const PROGRESS_KEY = "en-corto.alta";

export interface SavedProgress {
  name: string;
  clinic: string;
  price: string;
  holder: string;
  holderOther: boolean;
  /** «•••• 7198»: para decirle que ya la teníamos. Nunca la CLABE completa. */
  clabeMasked?: string;
}

export function toSaved(
  form: SignupForm,
  savedClabe?: string | null,
): SavedProgress {
  const masked = form.clabe.length === 18 ? maskClabe(form.clabe) : savedClabe;
  return {
    name: form.name,
    clinic: form.clinic,
    price: form.price,
    holder: form.holderOther ? form.holder : "",
    holderOther: form.holderOther,
    ...(masked ? { clabeMasked: masked } : {}),
  };
}

const str = (v: unknown) => (typeof v === "string" ? v : "");

/** Lee lo guardado; cualquier cosa rara cuenta como nada. */
export function parseSaved(raw: string | null): SavedProgress | null {
  if (!raw) return null;
  try {
    const o = JSON.parse(raw) as Record<string, unknown>;
    if (!o || typeof o !== "object") return null;
    const masked = str(o.clabeMasked);
    return {
      name: str(o.name),
      clinic: str(o.clinic),
      price: str(o.price),
      holder: str(o.holder),
      holderOther: o.holderOther === true,
      ...(/^•••• \d{4}$/.test(masked) ? { clabeMasked: masked } : {}),
    };
  } catch {
    return null;
  }
}

/** Junta el borrador del servidor (si hay) con lo guardado aquí (más reciente). */
export function resumeForm(
  draft: {
    name: string;
    clinic: string;
    price: string;
    holder: string;
  } | null,
  saved: SavedProgress | null,
): SignupForm {
  const base: SignupForm = { ...emptySignupForm };
  if (draft) {
    base.name = draft.name;
    base.clinic = draft.clinic;
    base.price = draft.price;
    base.holder = draft.holder;
    base.holderOther = draft.holder.trim() !== draft.name.trim();
    if (!base.holderOther) base.holder = "";
  }
  if (saved) {
    if (saved.name) base.name = saved.name;
    if (saved.clinic) base.clinic = saved.clinic;
    if (saved.price) base.price = saved.price;
    if (saved.holderOther || saved.holder) {
      base.holderOther = saved.holderOther;
      base.holder = saved.holder;
    }
  }
  return base;
}
