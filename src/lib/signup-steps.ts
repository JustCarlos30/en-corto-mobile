// El alta, un paso por pantalla: nombre, tipo de negocio, nombre del negocio,
// precio, anticipo, CLABE y titular, y al final la revisión. Cada pregunta dice por qué
// se pide. Por dentro es el mismo formulario de siempre
// (lib/profile.ts): la misma validación por campo (CLABE con dígito de control)
// y el mismo PUT /signup/draft → POST /signup/confirm. Aquí solo vive la lógica
// pura; la pantalla es app/alta.tsx.
import {
  type BusinessKind,
  businessOption,
  isBusinessKind,
  kindFromSpecialty,
  vocab,
} from "./business";
import { checkClabe, normalizeClabe } from "./clabe";
import {
  type DepositChoice,
  type DepositMode,
  depositBody,
  depositSummary,
  depositValues,
  emptyDeposit,
} from "./deposit";
import { formatMoney, parsePesos } from "./format";
import {
  emptyProfileForm,
  type ProfileForm,
  validateProfileForm,
} from "./profile";

export type StepId =
  | "name"
  | "kind"
  | "clinic"
  | "price"
  | "deposit"
  | "clabe"
  | "holder";
export type Screen = StepId | "review";

export const STEPS: readonly StepId[] = [
  "name",
  "kind",
  "clinic",
  "price",
  "deposit",
  "clabe",
  "holder",
];

export const TOTAL_STEPS = STEPS.length;

/**
 * Lo que se pide en el alta. El precio lo exige el contrato (`priceMinor`, de
 * 100 a 10,000,000). El anticipo se pregunta una vez, justo después del
 * precio: ninguno, un porcentaje o una cantidad fija (lib/deposit.ts).
 */
export interface SignupForm {
  name: string;
  /** Tipo de negocio; se manda en `specialty` (lib/business.ts). */
  kind: BusinessKind | null;
  clinic: string;
  price: string;
  /** mode null: todavía no contesta. */
  deposit: DepositChoice;
  /** Solo dígitos. Nunca se guarda en el teléfono. */
  clabe: string;
  holder: string;
  /** La cuenta es de otra persona (se escribe el titular a mano). */
  holderOther: boolean;
}

export const emptySignupForm: SignupForm = {
  name: "",
  kind: null,
  clinic: "",
  price: "",
  deposit: emptyDeposit,
  clabe: "",
  holder: "",
  holderOther: false,
};

/** «la cita», «la consulta», «el servicio». */
function theVisit(kind: BusinessKind | null): string {
  const v = vocab(kind).visit;
  return `${v === "servicio" ? "el" : "la"} ${v}`;
}

export interface StepCopy {
  title: string;
  placeholder: string;
  /** Por qué se pide, en una línea. */
  why: string;
}

/** El texto de cada paso, con las palabras del tipo de negocio. */
export function stepCopy(step: StepId, kind: BusinessKind | null): StepCopy {
  const v = vocab(kind);
  switch (step) {
    case "name":
      return {
        title: "¿Cómo te llamas?",
        placeholder: "Mariana Lozano",
        why: `Así te llama tu equipo. Son ${TOTAL_STEPS} pasos; ten a la mano tu CLABE.`,
      };
    case "kind":
      return {
        title: "¿Qué tipo de negocio tienes?",
        placeholder: "",
        why: `Para hablarte con tus palabras: ${kind ? `${v.clients}, ${v.visit}s` : "pacientes o clientes, consultas o citas"}.`,
      };
    case "clinic":
      return {
        title: v.placeQuestion,
        placeholder: v.placeExample,
        why: `Es el nombre que ven tus ${v.clients} en WhatsApp y en sus cobros.`,
      };
    case "price":
      return {
        title: `¿Cuánto cobras por ${v.visit}?`,
        placeholder: "",
        why: "Es el monto de cada cobro CoDi; lo cambias cuando quieras.",
      };
    case "deposit":
      return {
        title: `¿Pides anticipo para apartar ${theVisit(kind)}?`,
        placeholder: "",
        why: `Con anticipo, tu ${v.client} aparta su ${v.visit} pagando solo una parte; el resto lo cobras después. Lo cambias cuando quieras.`,
      };
    case "clabe":
      return {
        title: "Tu CLABE",
        placeholder: "18 dígitos",
        why: "Para que los cobros CoDi lleguen directo a tu cuenta.",
      };
    case "holder":
      return {
        title: "¿La cuenta está a tu nombre?",
        placeholder: "Nombre del titular, como aparece en el banco",
        why: "El banco lo revisa para que el dinero no se regrese.",
      };
  }
}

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
    : stepCopy("clabe", null).why;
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

/** El precio en centavos si ya es válido (para el ejemplo del anticipo). */
export function priceOf(form: SignupForm): number | null {
  const p = parsePesos(form.price);
  return p !== null && p >= 100 && p <= 10_000_000 ? p : null;
}

/**
 * Tras cambiar el precio desde la revisión: si el anticipo fijo ya no cabe
 * (no es menor que el precio nuevo), se pasa por el paso del anticipo.
 */
export function afterPriceChange(form: SignupForm): Screen {
  return form.deposit.mode && stepError("deposit", form) ? "deposit" : "review";
}

/** El titular que se manda: su nombre, o el que escribió si es de otra persona. */
export function holderOf(form: SignupForm): string {
  return (form.holderOther ? form.holder : form.name).trim();
}

/** El formulario de siempre (lib/profile), con el giro en `specialty`. */
export function toProfileForm(form: SignupForm): ProfileForm {
  return {
    ...emptyProfileForm,
    name: form.name,
    clinic: form.clinic,
    price: form.price,
    deposit: form.deposit,
    specialty: form.kind ? businessOption(form.kind).specialty : "",
    clabe: form.clabe,
    holder: holderOf(form),
  };
}

/** El error de un paso con la validación de siempre. null si está bien. */
export function stepError(step: StepId, form: SignupForm): string | null {
  if (step === "kind")
    return form.kind ? null : "Elige el que más se parezca a tu negocio.";
  const field = step === "holder" ? "holder" : step;
  const r = validateProfileForm(toProfileForm(form), { clabeRequired: true });
  if (r.ok) return null;
  return r.errors[field] ?? null;
}

/**
 * El cuerpo de PUT /signup/draft. `depositPercent` solo viaja si eligió
 * porcentaje (un servidor anterior que no lo conoce sigue aceptando el alta
 * sin anticipo o con fijo); nunca van los dos mayores que 0. null si falta algo.
 */
export function signupBody(form: SignupForm) {
  const r = validateProfileForm(toProfileForm(form), { clabeRequired: true });
  if (!r.ok || !r.values.clabe) return null;
  const { depositMinor, depositPercent, clabe, ...rest } = r.values;
  return {
    ...rest,
    ...depositBody({ depositMinor, depositPercent }),
    clabe,
  };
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
    {
      step: "kind",
      label: "Tipo de negocio",
      value: form.kind ? businessOption(form.kind).label : "",
    },
    { step: "clinic", label: "Negocio", value: form.clinic.trim() },
    {
      step: "price",
      label: `Precio por ${vocab(form.kind).visit}`,
      value: price === null ? form.price : formatMoney(price),
    },
    {
      step: "deposit",
      label: "Anticipo",
      value:
        form.deposit.mode === null
          ? ""
          : depositSummary(depositValues(form.deposit), price),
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
  kind?: BusinessKind;
  clinic: string;
  price: string;
  /** Lo que contestó del anticipo (sin contestar, falta). */
  deposit?: DepositChoice;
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
    ...(form.kind ? { kind: form.kind } : {}),
    clinic: form.clinic,
    price: form.price,
    ...(form.deposit.mode ? { deposit: form.deposit } : {}),
    holder: form.holderOther ? form.holder : "",
    holderOther: form.holderOther,
    ...(masked ? { clabeMasked: masked } : {}),
  };
}

const str = (v: unknown) => (typeof v === "string" ? v : "");

const MODES: readonly DepositMode[] = ["none", "percent", "fixed"];

function parseDeposit(v: unknown): DepositChoice | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const mode = MODES.find((m) => m === o.mode);
  if (!mode) return null;
  return {
    mode,
    percent: mode === "percent" ? str(o.percent) : "",
    fixed: mode === "fixed" ? str(o.fixed) : "",
  };
}

/** Lee lo guardado; cualquier cosa rara cuenta como nada. */
export function parseSaved(raw: string | null): SavedProgress | null {
  if (!raw) return null;
  try {
    const o = JSON.parse(raw) as Record<string, unknown>;
    if (!o || typeof o !== "object") return null;
    const masked = str(o.clabeMasked);
    const deposit = parseDeposit(o.deposit);
    return {
      name: str(o.name),
      ...(isBusinessKind(o.kind) ? { kind: o.kind } : {}),
      clinic: str(o.clinic),
      price: str(o.price),
      ...(deposit ? { deposit } : {}),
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
    specialty?: string;
    /**
     * Lo que el borrador ya tenía de anticipo, si era más que 0 (un 0 no
     * dice si ya contestó: se vuelve a preguntar).
     */
    deposit?: DepositChoice | null;
  } | null,
  saved: SavedProgress | null,
): SignupForm {
  const base: SignupForm = { ...emptySignupForm };
  if (draft) {
    base.name = draft.name;
    base.kind = kindFromSpecialty(draft.specialty);
    base.clinic = draft.clinic;
    base.price = draft.price;
    if (draft.deposit) base.deposit = draft.deposit;
    base.holder = draft.holder;
    base.holderOther = draft.holder.trim() !== draft.name.trim();
    if (!base.holderOther) base.holder = "";
  }
  if (saved) {
    if (saved.name) base.name = saved.name;
    if (saved.kind) base.kind = saved.kind;
    if (saved.clinic) base.clinic = saved.clinic;
    if (saved.price) base.price = saved.price;
    if (saved.deposit) base.deposit = saved.deposit;
    if (saved.holderOther || saved.holder) {
      base.holderOther = saved.holderOther;
      base.holder = saved.holder;
    }
  }
  return base;
}

// --- Aviso inmediato mientras escribe ----------------------------------------

export interface LiveHint {
  tone: "ok" | "info" | "bad";
  text: string;
}

/**
 * Lo que se dice debajo del cuadro mientras escribe (antes de «Continuar»).
 * Amable: no regaña mientras todavía está escribiendo; solo cuando ya se
 * puede saber que algo está mal (la CLABE completa con el último dígito mal).
 */
export function liveHint(step: StepId, form: SignupForm): LiveHint | null {
  const v = vocab(form.kind);
  switch (step) {
    case "name": {
      const n = form.name.trim();
      if (n.length < 2) return null;
      return { tone: "ok", text: `Mucho gusto, ${firstName(n)}.` };
    }
    case "clinic":
      return form.clinic.trim().length >= 2
        ? { tone: "ok", text: `Así lo verán tus ${v.clients}.` }
        : null;
    case "price": {
      if (!form.price.trim()) return null;
      const p = parsePesos(form.price);
      if (p === null)
        return {
          tone: "bad",
          text: "Escribe solo el número, por ejemplo 550.",
        };
      if (p < 100) return { tone: "info", text: "El mínimo es $1." };
      if (p > 10_000_000)
        return { tone: "bad", text: "El máximo es $100,000." };
      return {
        tone: "ok",
        text: `Cada ${v.visit} se cobrará en ${formatMoney(p)}.`,
      };
    }
    case "clabe": {
      const d = clabeDigits(form.clabe);
      if (d.length === 0) return null;
      if (d.length < 18) {
        const left = 18 - d.length;
        return {
          tone: "info",
          text: `${left === 1 ? "Falta 1 dígito" : `Faltan ${left} dígitos`}.`,
        };
      }
      return checkClabe(d).ok
        ? { tone: "ok", text: "CLABE válida." }
        : {
            tone: "bad",
            text: "Revisa la CLABE: el último dígito no coincide.",
          };
    }
    case "holder":
      return form.holderOther && form.holder.trim().length >= 2
        ? { tone: "ok", text: "Lo revisamos con el banco al activar." }
        : null;
    default:
      return null;
  }
}
