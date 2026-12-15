// «Primeros pasos»: la lista corta que sigue a la bienvenida, dentro del chat.
// Cada palomita sale de datos del servidor (lib/account-signals.ts), así que es
// la misma en otro teléfono; en el teléfono solo se guarda si la cerró o la
// plegó. Lógica pura: la tarjeta es ui/FirstStepsCard.tsx.
//
// Los pasos y de dónde sale cada palomita:
// 1. Cuenta lista — GET /me → bank.status `activa` (sin banco propio: lista).
//    Mientras el banco revisa, el paso «espera»: no hay nada que ella haga.
// 2. Agrega tu primer {cliente} — GET /patients trae al menos uno.
// 3. Agenda y cobra tu primera cita — algún cobro ya aprobado (GET /charges).
// 4. Pídele a tu {cliente} que te escriba por WhatsApp — SOLO si GET /me dice
//    `clientChannel: "window"` (sin plantilla de invitación; es un paso
//    temporal mientras WhatsApp aprueba las plantillas). Con `template`, sin
//    el dato o mientras carga, el paso no existe. La API no expone el último
//    mensaje del cliente ni el número de WhatsApp del negocio; cuenta como
//    hecho cuando algún cliente ya contestó por WhatsApp: eligió cómo pagar
//    o pagó (un cobro en `sending`, `pending` o `verified`).
// 5. Conecta tu calendario (opcional) — GET /connections, google-calendar activo.
import type { AccountSignals } from "./account-signals";
import type { AgentId } from "./agents";
import { bankView } from "./bank";
import type { Vocab } from "./business";

export type FirstStepId =
  | "cuenta"
  | "cliente"
  | "cita"
  | "whatsapp"
  | "calendario";

/** done: hecho · todo: le toca a ella · waiting: lo hace el banco · unknown: no se sabe. */
export type StepState = "done" | "todo" | "waiting" | "unknown";

export interface StepAction {
  /** Pantalla que abre. */
  href?: string;
  params?: Record<string, string>;
  /** Mensaje que deja escrito en el chat (ella lo manda). */
  draft?: string;
}

export interface FirstStep {
  id: FirstStepId;
  title: string;
  /** Una línea debajo del título (estado o por qué), o null. */
  detail: string | null;
  state: StepState;
  optional: boolean;
  /** Quién del equipo lo dice en el chat vacío. */
  agent: AgentId;
  /** Lo que dice ese agente, en una frase. */
  say: string;
  actionLabel: string;
  action: StepAction;
}

export interface Checklist {
  steps: FirstStep[];
  /** El paso que sigue (el resaltado), o null. */
  next: FirstStep | null;
  /** Pasos obligatorios hechos y cuántos son. */
  done: number;
  total: number;
  /** Todos los obligatorios hechos. */
  complete: boolean;
  /** Ya se sabe algo (para no pintar la lista vacía mientras carga). */
  anyKnown: boolean;
  /** Se sabe el estado de todos los obligatorios (ninguno cargando ni con error). */
  settled: boolean;
}

const state = (value: boolean | null): StepState =>
  value === null ? "unknown" : value ? "done" : "todo";

function bankStep(sig: AccountSignals): FirstStep {
  const base = {
    id: "cuenta" as const,
    title: "Cuenta lista",
    optional: false,
    agent: "banco" as const,
    actionLabel: "Revisar mi cuenta",
    action: { href: "/conectores" },
  };
  const b = sig.bank;
  if (b === null)
    return {
      ...base,
      detail: null,
      state: "unknown",
      say: "Estoy revisando tu cuenta.",
    };
  if (b === "none" || b === "activa")
    return {
      ...base,
      detail: b === "activa" ? "Activa: tus cobros llegan a tu cuenta." : null,
      state: "done",
      say: "Tu cuenta está activa.",
    };
  const view = bankView({ status: b });
  if (b === "rechazada")
    return {
      ...base,
      detail: "El banco la rechazó. Revisa la CLABE y el titular.",
      state: "todo",
      say: "El banco no aceptó tu cuenta. Revísala y la registro otra vez.",
    };
  return {
    ...base,
    detail: `${view.label}. Te avisamos cuando quede activa.`,
    state: "waiting",
    say: "El banco está revisando tu cuenta. Te aviso cuando quede activa.",
  };
}

function whatsappStep(
  sig: AccountSignals,
  v: Pick<Vocab, "client" | "clients">,
  who: string,
): FirstStep {
  return {
    id: "whatsapp",
    title: `Pídele a tu ${v.client} que te escriba por WhatsApp`,
    detail: `Solo mientras WhatsApp aprueba las plantillas: el equipo puede escribirle si tu ${v.client} te escribió en las últimas 24 horas.`,
    state: state(sig.charges === null ? null : sig.charges.answered),
    optional: false,
    agent: "recordatorio",
    say: `Pídele a ${who} que te escriba por WhatsApp: así le puedo mandar su cobro y sus recordatorios.`,
    actionLabel: `Ver mis ${v.clients}`,
    action: { href: "/pacientes" },
  };
}

/** Los pasos con su estado (cuatro, o cinco con el de WhatsApp), y cuál sigue. */
export function firstSteps(
  sig: AccountSignals,
  v: Pick<Vocab, "client" | "clients">,
): Checklist {
  const first = sig.clients?.firstName ?? null;
  const who = first ?? `tu ${v.client}`;
  const clients = sig.clients === null ? null : sig.clients.count > 0;
  const steps: FirstStep[] = [
    bankStep(sig),
    {
      id: "cliente",
      title: `Agrega tu primer ${v.client}`,
      detail: null,
      state: state(clients),
      optional: false,
      agent: "quien",
      say: `Empecemos por tu primer ${v.client}: con su nombre y su teléfono basta.`,
      actionLabel: `Agregar a mi primer ${v.client}`,
      action: { href: "/paciente/nuevo", params: { cobrar: "1" } },
    },
    {
      id: "cita",
      title: "Agenda y cobra tu primera cita",
      detail: null,
      state: state(sig.charges === null ? null : sig.charges.approved),
      optional: false,
      agent: "agenda",
      say: first
        ? `Dime cuándo viene ${first} y le preparo su cita con el cobro.`
        : "Dime cuándo es tu próxima cita y le preparo el cobro.",
      actionLabel: "Agendar mi primera cita",
      action: {
        draft: first
          ? `Agenda a ${first} mañana a las 10 y mándale su cobro`
          : "Agenda una cita mañana a las 10 y manda su cobro",
      },
    },
    ...(sig.clientChannel === "window" ? [whatsappStep(sig, v, who)] : []),
    {
      id: "calendario",
      title: "Conecta tu calendario",
      detail: null,
      state: state(sig.calendar),
      optional: true,
      agent: "agenda",
      say: "Si conectas tu calendario, veo tus citas sin que me las dictes.",
      actionLabel: "Conectar mi calendario",
      action: { href: "/conectores" },
    },
  ];
  const required = steps.filter((s) => !s.optional);
  const done = required.filter((s) => s.state === "done").length;
  const complete = done === required.length;
  const next = complete
    ? null
    : (required.find((s) => s.state === "todo") ??
      steps.find((s) => s.optional && s.state === "todo") ??
      null);
  // Ya hecho, el detalle de los pasos se calla (salvo la cuenta, que dice su estado).
  for (const s of steps)
    if (s.state === "done" && s.id !== "cuenta") s.detail = null;
  return {
    steps,
    next,
    done,
    total: required.length,
    complete,
    anyKnown: steps.some((s) => s.state !== "unknown"),
    settled: required.every((s) => s.state !== "unknown"),
  };
}

/** Lo que se guarda en este teléfono (solo comodidad, no el avance). */
export interface FirstStepsPrefs {
  /** La cerró: vuelve desde el menú («Primeros pasos»). */
  dismissed: boolean;
  /** La plegó a una línea. */
  collapsed: boolean;
  /** Ya vio «Listo, ya está todo». */
  celebrated: boolean;
}

export const DEFAULT_PREFS: FirstStepsPrefs = {
  dismissed: false,
  collapsed: false,
  celebrated: false,
};

export type CardMode = "hidden" | "open" | "collapsed" | "celebrate";

/**
 * Cómo se ve la tarjeta ahora. `celebrating`: se está mostrando «Listo».
 * `seen`: en esta sesión ya se vio sin terminar; si no, espera a saber todo
 * (una cuenta lista no ve la tarjeta asomarse mientras carga).
 */
export function cardMode(
  list: Checklist,
  prefs: FirstStepsPrefs,
  celebrating: boolean,
  seen = false,
): CardMode {
  if (celebrating) return "celebrate";
  if (!list.anyKnown || list.complete || prefs.dismissed) return "hidden";
  if (!list.settled && !seen) return "hidden";
  return prefs.collapsed ? "collapsed" : "open";
}

/**
 * ¿Toca «Listo, ya está todo»? Una sola vez y solo si en esta sesión se vio
 * la lista sin terminar (una cuenta que ya estaba lista en otro teléfono no lo
 * ve) y no la había cerrado.
 */
export function shouldCelebrate(
  list: Checklist,
  prefs: FirstStepsPrefs,
  sawIncomplete: boolean,
): boolean {
  return (
    list.complete && sawIncomplete && !prefs.celebrated && !prefs.dismissed
  );
}

/** El menú ofrece «Primeros pasos» mientras se sepa que falta algo. */
export function showInMenu(list: Checklist): boolean {
  return list.settled && !list.complete;
}

/** Se vio la lista sin terminar, sabiendo todo (para «Listo» y la tarjeta). */
export function sawIncomplete(list: Checklist): boolean {
  return list.settled && !list.complete;
}

/** Pasos que acaban de quedar hechos (para animar su palomita una vez). */
export function newlyDone(
  before: ReadonlyMap<FirstStepId, StepState> | null,
  steps: readonly FirstStep[],
): FirstStepId[] {
  if (!before) return [];
  return steps
    .filter((s) => {
      const was = before.get(s.id);
      return s.state === "done" && (was === "todo" || was === "waiting");
    })
    .map((s) => s.id);
}

/** Lee lo guardado; cualquier cosa rara vale como «nada guardado». */
export function parsePrefs(raw: string | null): FirstStepsPrefs {
  if (!raw) return DEFAULT_PREFS;
  try {
    const v = JSON.parse(raw) as Partial<
      Record<keyof FirstStepsPrefs, unknown>
    >;
    return {
      dismissed: v.dismissed === true,
      collapsed: v.collapsed === true,
      celebrated: v.celebrated === true,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

const safe = (operatorId: string) => operatorId.replace(/[^\w.-]/g, "_");
export const prefsKey = (operatorId: string) =>
  `en-corto.primeros-pasos.${safe(operatorId)}`;
