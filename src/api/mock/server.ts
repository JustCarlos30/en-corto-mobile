// API v1 simulada dentro de la app (EXPO_PUBLIC_API_MOCK=1, o sin
// EXPO_PUBLIC_API_URL). Implementa el contrato (openapi/openapi.yaml) en
// memoria para que todas las pantallas funcionen sin backend. Se usa como el
// `fetch` del cliente, así que sesión, refresh y SSE corren igual que en real.
//
// Simula también lo que haría el backend: el «banco» confirma el pago de Luis
// unos segundos después de aprobar el recordatorio. Fuera de la demo, solo el
// webhook de pey puede marcar un pago como verificado.
//
// No depende de React Native para poder probarse en Node.

import { alertText } from "../../lib/alerts";
import { checkClabe } from "../../lib/clabe";
import { depositFor } from "../../lib/deposit";
import {
  formatDateTime,
  formatMoney,
  formatTime,
  mxDay,
} from "../../lib/format";
import type { GoogleLoginError } from "../../lib/google-login";
import { pushEnabled } from "../../lib/notifications";
import { previewMessage, validateSoul } from "../../lib/soul";
import { SOUL_DEFAULTS, SOUL_LIMITS, type Soul } from "../soul";
import type { SseFetch, SseResponse, StreamReader } from "../sse";
import type {
  AppEvent,
  BankStatus,
  Charge,
  ChatMessage,
  Device,
  ErrorCode,
  Me,
  Patient,
  PatientAlertKind,
  Plan,
  PlanStep,
  PushData,
  Scope,
  SignupDraft,
  TokenPair,
} from "../types";
import {
  type DemoProfile,
  demoProfile,
  LUIS_PENDIENTE,
  PRICE,
  patientId,
  seed,
} from "./data";
import {
  ISO_WITH_OFFSET,
  MESSAGE_MAX,
  MESSAGES_PER_PLAN,
  messageProblem,
  moveProblem,
  windowOpen,
} from "./rules";

export interface MockOptions {
  baseUrl: string;
  now?: () => number;
  /** Retraso simulado de red (ms). */
  latency?: number;
  /** Multiplica los tiempos de las simulaciones (0 = inmediato). */
  timeScale?: number;
  /**
   * Cuánto tarda el «worker» en cancelar un cobro o ejecutar un plan aprobado.
   * 0 (omisión): termina dentro de la espera del api y responde 200. Más que
   * eso: responde 202 al cancelar (o el plan sigue `pending` al aprobar) y el
   * cambio llega después por /events, como cuando el worker no alcanza los 4 s.
   */
  workerMs?: number;
  /**
   * Guion del paciente simulado: poco después de abrir la app te escribe y pide
   * mover su cita (un plan de paciente que convive con el tuyo). Solo la app en
   * modo demo lo activa; las pruebas lo disparan a mano.
   */
  patientScenario?: boolean;
  /** Mensajes a pacientes activados en el consultorio (false → 422). */
  messagesEnabled?: boolean;
  /** Canal con el cliente que anuncia GET /me (omisión: `template`). */
  clientChannel?: "template" | "window";
  /** Como BANK_ROUTING=required: sin CLABE activa, `canCharge: false`. */
  requireOwnAccount?: boolean;
}

/** Un push como lo mandaría el worker por Expo (DECISIONS D5). */
export interface MockPush {
  title: string;
  body: string;
  data: PushData;
}

type Json = Record<string, unknown> | unknown[] | null;
type Reply = { status: number; body?: Json; headers?: Record<string, string> };
type Ctx = {
  params: Record<string, string>;
  query: Record<string, string>;
  body: unknown;
  session: MockSession | null;
};

interface MockSession {
  id: string;
  phone: string;
  scope: Scope;
  label?: string;
  createdAt: string;
  lastUsedAt: string;
  revoked: boolean;
}

interface Account {
  phone: string;
  active: boolean;
  profile: DemoProfile | null;
  draft:
    | (Omit<SignupDraft, "clabeMasked"> & {
        clabe: string;
        depositPercent?: number;
      })
    | null;
  bank: BankState;
}

interface BankState {
  status: BankStatus;
  reason?: string;
  updatedAt: string;
  /** Cada registro nuevo cancela los temporizadores del anterior. */
  run: number;
}

const BANK_MESSAGE: Record<BankStatus, string> = {
  "por-registrar": "Vamos a registrar tu CLABE con el banco.",
  registrando: "Estamos registrando tu CLABE con el banco.",
  pendiente:
    "El banco está revisando tu cuenta. Te avisamos aquí en cuanto quede activa.",
  activa: "Tu cuenta está activa. Los cobros CoDi llegan directo a ella.",
  rechazada:
    "El banco rechazó la cuenta: el titular no coincide con la CLABE. Corrige los datos o vuelve a intentarlo.",
  "pendiente-manual":
    "Vamos a revisar tu cuenta a mano. No hace falta que hagas nada.",
};

const CODI: Partial<Record<BankStatus, "PROCESSING" | "ACTIVE" | "ERROR">> = {
  pendiente: "PROCESSING",
  activa: "ACTIVE",
  rechazada: "ERROR",
};

/** Solicitud de conexión con bearer (D8): ligada a la sesión que la pidió. */
interface OAuthRequest {
  state: string;
  binding: string;
  ticket?: string;
  sessionId: string;
  provider: string;
  returnTo: "web" | "app" | "app-link";
  status: "open" | "returned" | "done";
  expiresAt: number;
  returnedAt?: number;
}

const COMPLETE_WINDOW_MS = 5 * 60_000;
const OAUTH_ORIGIN = "https://app.example.test";

const ACCESS_MS = 15 * 60_000;
const REFRESH_MS = 30 * 86_400_000;
const ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

function token(): string {
  let t = "";
  for (let i = 0; i < 43; i++) t += ALPHABET[Math.floor(Math.random() * 64)];
  return t;
}

const err = (status: number, code: ErrorCode, message: string): Reply => ({
  status,
  body: { error: { code, message } },
});
const ok = (body: Json, status = 200): Reply => ({ status, body });
const masked = (clabe: string) => `•••• ${clabe.slice(-4)}`;
/** Minúsculas y sin acentos (quita las marcas combinantes U+0300–U+036F). */
const fold = (s: string) =>
  Array.from(s.normalize("NFD"))
    .filter((ch) => {
      const code = ch.charCodeAt(0);
      return code < 0x300 || code > 0x36f;
    })
    .join("")
    .toLowerCase();

function parseQuery(qs: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of qs.split("&")) {
    if (!part) continue;
    const [k = "", v = ""] = part.split("=");
    out[decodeURIComponent(k)] = decodeURIComponent(v.replace(/\+/g, " "));
  }
  return out;
}

function paginate<T>(items: T[], query: Record<string, string>) {
  const limit = Math.min(200, Math.max(1, Number(query.limit ?? 50) || 50));
  const start = Number(query.cursor ?? 0) || 0;
  const page = items.slice(start, start + limit);
  const next = start + limit < items.length ? String(start + limit) : null;
  return { items: page, nextCursor: next };
}

/** Lo que un paso del plan necesita al ejecutarse (el contrato solo expone el texto). */
interface StepMeta {
  chargeId?: string;
  patientId?: string;
  amountMinor?: number;
  at?: string;
  concept?: string;
  /** Anticipo explícito de una línea «Cobrar … | anticipo …». */
  depositMinor?: number;
  attendance?: Charge["attendance"];
  /** Fecha de la cita cuando el paciente pidió el cambio (para detectar que ya se movió). */
  from?: string;
  patientRequest?: boolean;
  phone?: string;
  text?: string;
}
type NewStep = Omit<PlanStep, "state"> & { meta?: StepMeta };

const ATTENDANCE_WORDS: Record<string, Charge["attendance"]> = {
  asistio: "attended",
  falto: "missed",
  cancelada: "cancelled",
};
const ATTENDANCE_DONE: Record<Charge["attendance"], string> = {
  scheduled: "agendada",
  attended: "asistió",
  missed: "no asistió",
  cancelled: "canceló",
};

/** Credencial de demostración de «Entrar con correo» (no es de nadie). */
export const DEMO_EMAIL = "demo@example.com";
export const DEMO_PASSWORD = "demo-demo";

export function createMockServer(opts: MockOptions) {
  const now = opts.now ?? Date.now;
  const latency = opts.latency ?? 250;
  const scale = opts.timeScale ?? 1;
  const later = (ms: number, fn: () => void) => setTimeout(fn, ms * scale);
  const iso = () => new Date(now()).toISOString();

  const db = seed(now());
  // El alma del equipo (GET/PUT /soul). Mariana ya la tiene; una cuenta nueva
  // empieza con los valores por omisión y `updatedAt: null`.
  let soul: Soul = {
    voice: "cercana",
    treatment: "tu",
    introduction:
      "Soy Mariana, nutrióloga de Nutrición Lozano. Aquí te acompaño con tu plan.",
    rules: "No agendo domingos\nPido anticipo de $200",
    updatedAt: new Date(now() - 9 * 86_400_000).toISOString(),
  };
  const accounts = new Map<string, Account>();
  const sessions = new Map<string, MockSession>();
  /** Códigos de un solo uso de «Entrar con Google» → teléfono de la cuenta demo. */
  const googleCodes = new Map<string, string>();
  function mintGoogleCode(phone = "5512345678"): string {
    const code = token();
    googleCodes.set(code, phone);
    return code;
  }
  const access = new Map<string, { sessionId: string; expiresAt: number }>();
  const refresh = new Map<
    string,
    { sessionId: string; used: boolean; expiresAt: number }
  >();
  const devices = new Map<string, Device & { token: string }>();
  const chatClientIds = new Map<string, ChatMessage>();
  let seq = 0;
  let ids = 100;
  const events: AppEvent[] = [];
  const subscribers = new Set<(e: AppEvent) => void>();
  const pushListeners = new Set<(p: MockPush) => void>();
  const workerMs = opts.workerMs ?? 0;
  const approving = new Set<string>();
  const stepMeta = new WeakMap<PlanStep, StepMeta>();
  const oauth = new Map<string, OAuthRequest>();
  /** Última vez que cada paciente le escribió al consultorio (ventana de 24 h). */
  const inbound = new Map<string, number>(
    Object.entries(db.inbound).map(([id, ago]) => [id, now() - ago]),
  );
  const messagesEnabled = opts.messagesEnabled ?? true;
  let unavailable = false;
  let scenarioArmed = opts.patientScenario === true;
  // D30: avisar de citas sin confirmar N horas antes (0 = apagado). Como la
  // pregunta del equipo ya se contestó que sí, la demo arranca en 2.
  let unconfirmedAlertHours: 0 | 1 | 2 | 3 = 2;

  // ---- cuentas y sesiones -------------------------------------------------

  /** Teléfonos que terminan en 0000 no tienen cuenta: sirven para probar el alta. */
  function account(phone: string): Account {
    let a = accounts.get(phone);
    if (!a) {
      const isNew = phone.endsWith("0000");
      a = {
        phone,
        active: !isNew,
        profile: isNew ? null : { ...demoProfile },
        draft: null,
        bank: { status: "activa", updatedAt: iso(), run: 0 },
      };
      accounts.set(phone, a);
    }
    return a;
  }

  function issue(sessionId: string): TokenPair {
    const s = sessions.get(sessionId) as MockSession;
    const a = token();
    const r = token();
    access.set(a, { sessionId, expiresAt: now() + ACCESS_MS });
    refresh.set(r, { sessionId, used: false, expiresAt: now() + REFRESH_MS });
    return {
      accessToken: a,
      accessExpiresAt: new Date(now() + ACCESS_MS).toISOString(),
      refreshToken: r,
      refreshExpiresAt: new Date(now() + REFRESH_MS).toISOString(),
      scope: s.scope,
    };
  }

  function revoke(sessionId: string) {
    const s = sessions.get(sessionId);
    if (s) s.revoked = true;
    for (const [k, v] of access)
      if (v.sessionId === sessionId) access.delete(k);
    for (const [k, v] of refresh)
      if (v.sessionId === sessionId) refresh.delete(k);
  }

  function authenticate(header: string | null): MockSession | null {
    const m = /^Bearer (\S+)$/.exec(header ?? "");
    if (!m) return null;
    const entry = access.get(m[1] as string);
    if (!entry || entry.expiresAt <= now()) return null;
    const s = sessions.get(entry.sessionId);
    if (!s || s.revoked) return null;
    s.lastUsedAt = iso();
    return s;
  }

  function me(s: MockSession): Me {
    const a = account(s.phone);
    const p = a.profile ?? demoProfile;
    return {
      operatorId: `op-${s.phone.slice(-4)}`,
      businessId: "biz-demo",
      phone: s.phone,
      profile: {
        name: p.name,
        clinic: p.clinic,
        ...(p.specialty ? { specialty: p.specialty } : {}),
        priceMinor: p.priceMinor,
        depositMinor: p.depositMinor,
        depositPercent: p.depositPercent ?? 0,
        clabeMasked: masked(p.clabe),
        holder: p.holder,
      },
      bank: {
        status: a.bank.status,
        ...(CODI[a.bank.status] ? { codiStatus: CODI[a.bank.status] } : {}),
        ...(a.bank.reason ? { reason: a.bank.reason } : {}),
        updatedAt: a.bank.updatedAt,
        message: BANK_MESSAGE[a.bank.status],
        canRetry: a.bank.status === "rechazada",
      },
      channel: "en-corto",
      clientChannel: opts.clientChannel ?? "template",
      unconfirmedAlertHours,
      canCharge: !opts.requireOwnAccount || a.bank.status === "activa",
    };
  }

  // ---- eventos ------------------------------------------------------------

  function publish<T extends AppEvent["type"]>(
    type: T,
    data: AppEvent["data"],
  ) {
    seq++;
    const e: AppEvent = { id: String(seq), type, at: iso(), data };
    events.push(e);
    if (events.length > 500) events.shift();
    for (const s of subscribers) s(e);
  }

  /**
   * El worker manda push solo de estos tres tipos y si la preferencia lo
   * permite (D5). En la demo el «dispositivo» es la propia app, así que no
   * exige haber registrado un token.
   */
  function notify(data: PushData, title: string, body: string) {
    if (!pushEnabled(data.type, db.prefs)) return;
    const p: MockPush = { title, body, data };
    for (const l of pushListeners) l(p);
  }

  function setPlanStatus(p: Plan, status: Plan["status"]) {
    p.status = status;
    // Como el api real: un plan que vence no deja pasos «por aprobar».
    if (status === "expired")
      for (const st of p.steps)
        if (st.state === "pending") st.state = "skipped";
    publish("plan.updated", { planId: p.id, status });
  }

  // ---- registro de la CLABE (worker simulado) -------------------------------

  /**
   * Lo que haría el worker: por-registrar → registrando → pendiente → activa.
   * Con `reject` el banco rechaza una vez (así se ve el reintento). Cada cambio
   * de estado publica `bank.updated`, salvo `registrando` (el contrato no lo
   * avisa).
   */
  function runBank(a: Account, reject: boolean) {
    const run = ++a.bank.run;
    const live = () => a.bank.run === run;
    const set = (status: BankStatus, reason?: string) => {
      a.bank.status = status;
      a.bank.reason = reason;
      a.bank.updatedAt = iso();
      if (status !== "registrando") publish("bank.updated", { status });
    };
    later(2500, () => {
      if (!live()) return;
      a.bank.status = "registrando";
      a.bank.updatedAt = iso();
      later(2500, () => {
        if (!live()) return;
        if (reject) return set("rechazada", "INVALID_CLABE");
        set("pendiente");
        later(3000, () => live() && set("activa"));
      });
    });
  }

  // ---- avisos del paciente ---------------------------------------------------

  /** `patient.alert` por SSE y push; el «mover» con plan no manda push (ya avisa plan.created). */
  function patientAlert(
    chargeId: string,
    kind: PatientAlertKind,
    planId?: string,
    extra: { alias?: string; appointmentAt?: string } = {},
  ) {
    const data = { chargeId, kind, ...(planId ? { planId } : {}), ...extra };
    publish("patient.alert", data);
    if (kind === "move_requested" && planId) return;
    const c = db.charges.find((x) => x.id === chargeId);
    notify(
      { type: "patient.alert", ...data },
      alertText(kind).title,
      c ? c.patient.alias : "Un paciente",
    );
  }

  /** El paciente le escribe al consultorio: abre su ventana de 24 h. */
  function patientWrites(patientId: string, agoMs = 0) {
    inbound.set(patientId, now() - agoMs);
  }

  // ---- reglas simuladas ---------------------------------------------------

  function planChargeId(p: Plan): string | undefined {
    for (const st of p.steps) {
      const id = stepMeta.get(st)?.chargeId;
      if (id) return id;
    }
    return undefined;
  }

  /** Un «mover cita» del paciente que vence o se rechaza: la cita sigue igual. */
  function releasePatientMove(p: Plan) {
    const chargeId = p.source === "patient" ? planChargeId(p) : undefined;
    if (chargeId) patientAlert(chargeId, "move_released");
  }

  function expirePlans() {
    for (const p of db.plans) {
      if (p.status === "pending" && new Date(p.expiresAt).getTime() <= now()) {
        setPlanStatus(p, "expired");
        releasePatientMove(p);
      }
    }
  }

  /** Por qué no se puede cancelar (D24), o null: los motivos del 409 del servidor. */
  function cancelProblem(c: Charge): string | null {
    if (c.status === "verified")
      return "Ese cobro ya se pagó; no se puede cancelar.";
    if (c.status === "cancelled") return "Ese cobro ya estaba cancelado.";
    if (c.status === "sending")
      return "Ese cobro se está enviando al banco en este momento; intenta de nuevo en un minuto.";
    return null;
  }

  function setChargeStatus(c: Charge, status: Charge["status"]) {
    c.status = status;
    publish("charge.updated", { chargeId: c.id, status });
  }

  /** El «banco» confirma el pago (solo en la demo). */
  function bankConfirms(c: Charge) {
    if (c.status === "verified" || c.status === "cancelled") return;
    c.status = "verified";
    c.verifiedAt = iso();
    publish("charge.updated", { chargeId: c.id, status: "verified" });
    publish("payment.verified", {
      chargeId: c.id,
      amountMinor: c.amountMinor,
      alias: c.patient.alias,
      verifiedAt: c.verifiedAt,
    });
    notify(
      { type: "payment.verified", chargeId: c.id },
      "¡Ya cayó!",
      `${c.patient.alias} pagó ${formatMoney(c.amountMinor)}`,
    );
  }

  function pendingLuis(): Charge | undefined {
    const today = mxDay(new Date(now()));
    return db.charges.find(
      (c) =>
        c.patient.id === LUIS_PENDIENTE &&
        c.status === "pending" &&
        mxDay(new Date(c.appointmentAt)) === today,
    );
  }

  function proposePlan(
    steps: NewStep[],
    source: Plan["source"],
    missing?: NonNullable<Plan["missing"]>,
  ): Plan {
    // Un plan nuevo solo reemplaza a los de su carril: el último de la operadora
    // (asistente o app) o el «mover cita» del mismo paciente. Los demás siguen.
    const chargeId = steps.find((x) => x.meta?.chargeId)?.meta?.chargeId;
    for (const p of db.plans) {
      if (p.status !== "pending") continue;
      const sameLane =
        source === "patient"
          ? p.source === "patient" && planChargeId(p) === chargeId
          : p.source !== "patient";
      if (sameLane) setPlanStatus(p, "expired");
    }
    const plan: Plan = {
      id: `plan-${++ids}`,
      status: "pending",
      source,
      createdAt: iso(),
      expiresAt: new Date(now() + 30 * 60_000).toISOString(),
      steps: steps.map(({ meta, ...step }) => {
        const planStep: PlanStep = { ...step, state: "pending" };
        if (meta) stepMeta.set(planStep, meta);
        return planStep;
      }),
      ...(missing?.length ? { missing } : {}),
    };
    db.plans.unshift(plan);
    publish("plan.created", {
      planId: plan.id,
      steps: plan.steps.length,
      expiresAt: plan.expiresAt,
    });
    const asked =
      source === "patient"
        ? db.charges.find((c) => c.id === planChargeId(plan))
        : undefined;
    notify(
      { type: "plan.created", planId: plan.id },
      "En Corto",
      asked
        ? `${asked.patient.alias} quiere cambiar su cita`
        : "Tu equipo propone algo por aprobar",
    );
    return plan;
  }

  function executeStep(step: PlanStep): void {
    step.state = "done";
    const m = stepMeta.get(step);
    const target = m?.chargeId
      ? db.charges.find((c) => c.id === m.chargeId)
      : undefined;
    if (step.kind === "remind") {
      // Con id de cobro (formulario de la app) o el de Luis del plan de la demo.
      const c =
        target ?? (/Luis Peña/.test(step.summary) ? pendingLuis() : undefined);
      if (m?.at && Date.parse(m.at) > now() + 60_000) {
        // Programado: todavía no se le escribe a nadie.
        step.result = `Programado para ${formatTime(m.at)}.`;
        return;
      }
      step.result = `Le escribí a ${c?.patient.alias ?? "tu paciente"}.`;
      if (c && c.patient.id === LUIS_PENDIENTE && c.status === "pending") {
        // El paciente simulado elige cómo pagar y el banco confirma.
        later(1500, () => patientAlert(c.id, "payment_sent"));
        later(5000, () => bankConfirms(c));
      }
      return;
    }
    if (step.kind === "cancel" && target) {
      // Al ejecutar se revisa de nuevo con el cobro como está ahora (D24).
      const why = cancelProblem(target);
      if (why) {
        step.state = "failed";
        step.result = `⚠️ No cancelé el cobro: ${why}`;
        return;
      }
      const codiSent = ["pending", "unknown", "expired"].includes(
        target.status,
      );
      setChargeStatus(target, "cancelled");
      step.result = codiSent
        ? `Cancelé el cobro de *${target.patient.alias}*. El cobro CoDi que ya le llegó no se puede retirar de su banco: si lo paga, el pago cuenta igual.`
        : `Cancelé el cobro de *${target.patient.alias}* y ya no se le manda nada.`;
      return;
    }
    if (step.kind === "attendance") {
      const c =
        target ??
        db.charges.find(
          (x) =>
            x.patient.id === LUIS_PENDIENTE && x.attendance === "scheduled",
        );
      const value = m?.attendance ?? "attended";
      if (c) {
        c.attendance = value;
        publish("charge.updated", { chargeId: c.id, status: c.status });
      }
      step.result = `Asistencia marcada: ${ATTENDANCE_DONE[value]}.`;
      return;
    }
    if (step.kind === "move" && m?.at) {
      // Al ejecutar se revisa todo de nuevo con datos frescos (D17).
      if (m.patientRequest && target && target.appointmentAt !== m.from) {
        step.state = "failed";
        step.result = "⚠️ Esa cita ya no se puede mover.";
        return;
      }
      const why = moveProblem(target, Date.parse(m.at), now());
      if (why || !target) {
        step.state = "failed";
        step.result = `⚠️ No moví la cita: ${why ?? "esa cita no existe o no es tuya."}`;
        return;
      }
      target.appointmentAt = m.at;
      publish("charge.updated", { chargeId: target.id, status: target.status });
      const moved = `Cita movida al ${formatDateTime(m.at)}.`;
      if (m.patientRequest) {
        step.result = `${moved} Le avisé a ${target.patient.alias}.`;
        return;
      }
      // La operadora la movió por su cuenta: al paciente se le avisa solo si
      // su ventana de 24 h está abierta; si no, el paso queda `done` con aviso.
      const id = target.patient.id;
      step.result =
        id && windowOpen(inbound.get(id), now())
          ? `${moved} Le avisé a ${target.patient.alias}.`
          : `${moved} ⚠️ No le avisé a *${target.patient.alias}*: la ventana de 24 h de WhatsApp está cerrada. Avísale tú del nuevo horario.`;
      return;
    }
    if (step.kind === "message" && m?.phone) {
      const patient = db.patients.find((p) => p.phone === m.phone);
      const why = messageProblem(
        patient && { ...patient, lastInboundAt: inbound.get(patient.id) },
        now(),
        messagesEnabled,
      );
      if (why || !patient) {
        step.state = "failed";
        step.result = `⚠️ No le escribí a ${patient ? `*${patient.alias}*` : "ese paciente"}: ${why}`;
        return;
      }
      step.result = `Le escribí a ${patient.alias}.`;
      return;
    }
    if (step.kind === "chargeNew" && m?.patientId) {
      const patient = db.patients.find((p) => p.id === m.patientId) as Patient;
      const c: Charge = {
        id: `c-${++ids}`,
        patient: {
          id: patient.id,
          alias: patient.alias,
          phoneLast4: patient.phone.slice(-4),
        },
        amountMinor: m.amountMinor ?? PRICE,
        ...(m.depositMinor ? { depositMinor: m.depositMinor } : {}),
        concept: m.concept ?? "Consulta",
        appointmentAt: m.at ?? iso(),
        status: "pending",
        attendance: "scheduled",
        payMethod: "push",
        createdAt: iso(),
        approvedAt: iso(),
        expiresAt: new Date(now() + 86_400_000).toISOString(),
      };
      db.charges.push(c);
      publish("charge.updated", { chargeId: c.id, status: c.status });
      step.result = `Cobro de ${formatMoney(c.amountMinor)} enviado a ${patient.alias}.`;
      // Solo en la demo: el paciente simulado elige cómo pagar, confirma que
      // viene y el «banco» confirma el pago unos segundos después.
      later(2000, () => patientAlert(c.id, "payment_sent"));
      later(5000, () => patientAlert(c.id, "attendance_confirmed"));
      later(8000, () => bankConfirms(c));
      return;
    }
    if (step.kind === "charge" && target) {
      if (target.status !== "draft") {
        step.state = "failed";
        step.result = `⚠️ No mandé el cobro: ${target.patient.alias} ya tiene uno.`;
        return;
      }
      target.status = "pending";
      target.approvedAt = iso();
      target.expiresAt = new Date(now() + 86_400_000).toISOString();
      publish("charge.updated", { chargeId: target.id, status: "pending" });
      step.result = `Cobro de ${formatMoney(target.amountMinor)} mandado a ${target.patient.alias}. Esperando al banco.`;
      later(2000, () => patientAlert(target.id, "payment_sent"));
      later(8000 + (chargeSeq++ % 4) * 1500, () => bankConfirms(target));
      return;
    }
    if (step.kind === "event" && m?.patientId && m.at) {
      const patient = db.patients.find((x) => x.id === m.patientId) as Patient;
      const c: Charge = {
        id: `c-${++ids}`,
        patient: {
          id: patient.id,
          alias: patient.alias,
          phoneLast4: patient.phone.slice(-4),
        },
        amountMinor: PRICE,
        totalMinor: PRICE,
        ...depositOf(PRICE),
        concept: "Consulta",
        appointmentAt: m.at,
        status: "draft",
        attendance: "scheduled",
        payMethod: "push",
        createdAt: iso(),
      };
      db.charges.push(c);
      publish("charge.updated", { chargeId: c.id, status: "draft" });
      step.result = `Cita creada para el ${formatDateTime(m.at)}. Aún no se le cobra.`;
      return;
    }
    if (step.kind === "remember" && m?.text) {
      db.memory.unshift({
        id: `f${++ids}`,
        subject: m.concept ?? "Consultorio",
        fact: m.text,
        approvedAt: iso(),
      });
      step.result = "Guardado en lo que recuerdo.";
      return;
    }
    step.result = "Hecho.";
  }

  let chargeSeq = 0;

  /** El perfil con el que se arman los cobros nuevos (el último activo). */
  let chargeProfile: DemoProfile = demoProfile;
  /** El anticipo de un cobro nuevo: fijo, o el porcentaje del total en pesos. */
  function depositOf(totalMinor: number): { depositMinor?: number } {
    const d = depositFor(totalMinor, {
      depositMinor: chargeProfile.depositMinor,
      depositPercent: chargeProfile.depositPercent ?? 0,
    });
    return d > 0 ? { depositMinor: d } : {};
  }

  function todaySummary(): string {
    const today = mxDay(new Date(now()));
    const list = db.charges.filter(
      (c) =>
        mxDay(new Date(c.appointmentAt)) === today && c.status !== "cancelled",
    );
    const paid = list.filter((c) => c.status === "verified");
    const total = paid.reduce((s, c) => s + c.amountMinor, 0);
    return `Van ${paid.length} de ${list.length}: ${formatMoney(total)} confirmados por el banco.`;
  }

  /** Una cita nueva con su cobro (paso `chargeNew`), por aprobar. */
  function chargeNewReply(
    patient: Patient,
    at: string,
  ): { text: string; planId: string } {
    const plan = proposePlan(
      [
        {
          n: 1,
          kind: "chargeNew",
          summary: `Cobrar ${formatMoney(PRICE)} a ${patient.alias} · cita ${formatDateTime(at)} · Consulta`,
          meta: {
            patientId: patient.id,
            amountMinor: PRICE,
            at,
            concept: "Consulta",
          },
        },
      ],
      "assistant",
    );
    return {
      text: `Te dejé la cita de ${patient.alias} con su cobro por aprobar. Nada sale hasta que lo apruebes.`,
      planId: plan.id,
    };
  }

  /** «Reagenda … para mañana a las 11:00»: arma un paso `move` o pregunta lo que falta. */
  function rescheduleReply(
    text: string,
  ): { text: string; planId?: string } | null {
    const t = fold(text);
    const patient =
      db.patients.find((p) => t.includes(fold(p.alias))) ??
      (() => {
        const byFirst = db.patients.filter((p) =>
          t.includes(fold(p.alias.split(" ")[0] ?? "~")),
        );
        return byFirst.length === 1 ? byFirst[0] : undefined;
      })();
    if (!patient)
      return { text: "¿De quién es la cita? Dime el nombre del paciente." };
    const charge = db.charges
      .filter(
        (c) =>
          c.patient.id === patient.id &&
          c.attendance === "scheduled" &&
          c.status !== "cancelled" &&
          Date.parse(c.appointmentAt) > now() - 12 * 3_600_000,
      )
      .sort((a, b) => a.appointmentAt.localeCompare(b.appointmentAt))[0];
    if (!charge)
      return {
        text: `${patient.alias} no tiene una cita agendada que se pueda mover.`,
      };
    const after = t.split(/\bpara\b/)[1] ?? "";
    const dayWord = /pasado manana/.test(after)
      ? 2
      : /manana/.test(after)
        ? 1
        : /\bhoy\b/.test(after)
          ? 0
          : null;
    const clock = /(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/.exec(after);
    if (dayWord === null && !clock)
      return {
        text: `¿Para cuándo la quieres? Dime el día y la hora, por ejemplo «mañana a las 11:00».`,
      };
    const oldDay = mxDay(new Date(charge.appointmentAt));
    const base = dayWord === null ? oldDay : mxDay(new Date(now()), dayWord);
    let hhmm = formatTime(charge.appointmentAt);
    if (clock) {
      let h = Number(clock[1]);
      if (clock[3] === "pm" && h < 12) h += 12;
      if (clock[3] === "am" && h === 12) h = 0;
      if (h > 23) return { text: "Esa hora no existe. Dime una de 0 a 23." };
      hhmm = `${String(h).padStart(2, "0")}:${clock[2] ?? "00"}`;
    }
    const at = new Date(`${base}T${hhmm}:00-06:00`).toISOString();
    const plan = proposePlan(
      [
        {
          n: 1,
          kind: "move",
          summary: `Mover la cita de ${patient.alias} (${formatDateTime(charge.appointmentAt)}) al ${formatDateTime(at)}`,
          meta: { chargeId: charge.id, at },
        },
      ],
      "assistant",
    );
    return {
      text: `Listo, te dejé el cambio abajo. No le aviso a ${patient.alias} hasta que lo apruebes.`,
      planId: plan.id,
    };
  }

  // ---- asistente de la demo ----------------------------------------------
  // Entiende los guiones de la landing: cobrar las citas de hoy, recordar un
  // dato, recordarle solo a quien falta, crear una cita y reagendar. Si un
  // nombre es ambiguo (dos Luis) pregunta cuál en vez de adivinar.

  let ask: { text: string } | null = null;

  const STOP = new Set(["de", "la", "el", "los", "las", "del", "por", "para"]);

  /** Quién es quién: un paciente, varios (hay que preguntar) o ninguno. */
  function whoIs(t: string): {
    one?: Patient;
    many?: Patient[];
  } {
    const full = db.patients.filter((p) => t.includes(fold(p.alias)));
    if (full.length === 1) return { one: full[0] as Patient };
    const last4 = /\b(\d{4})\b/.exec(t)?.[1];
    let hits = db.patients.filter((p) =>
      fold(p.alias)
        .split(" ")
        .some(
          (w) =>
            w.length > 2 && !STOP.has(w) && new RegExp(`\\b${w}\\b`).test(t),
        ),
    );
    if (last4) hits = hits.filter((p) => p.phone.endsWith(last4));
    if (hits.length === 1) return { one: hits[0] as Patient };
    if (hits.length > 1) return { many: hits };
    return {};
  }

  const todays = () => {
    const today = mxDay(new Date(now()));
    return db.charges
      .filter(
        (c) =>
          mxDay(new Date(c.appointmentAt)) === today &&
          c.status !== "cancelled",
      )
      .sort((x, y) => x.appointmentAt.localeCompare(y.appointmentAt));
  };

  const askWhich = (many: Patient[], text: string) => {
    ask = { text };
    const first = (many[0] as Patient).alias.split(" ")[0];
    const list = many
      .map((p) => `${p.alias} (•••• ${p.phone.slice(-4)})`)
      .join(" y ");
    return {
      text: `¿Cuál ${first}? Tienes ${many.length === 2 ? "dos" : many.length}: ${list}. Dime el nombre completo.`,
    };
  };

  function parseWhen(t: string): { day: string; hhmm: string } | string {
    const dayWord = /pasado manana/.test(t)
      ? 2
      : /manana/.test(t)
        ? 1
        : /\bhoy\b/.test(t)
          ? 0
          : null;
    if (dayWord === null) return "¿Para qué día? Dime «hoy» o «mañana».";
    const clock = /(?:a las|a la)\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/.exec(t);
    if (!clock) return "¿A qué hora? Por ejemplo «a las 5 pm».";
    let h = Number(clock[1]);
    if (clock[3] === "pm" && h < 12) h += 12;
    if (clock[3] === "am" && h === 12) h = 0;
    if (h > 23) return "Esa hora no existe. Dime una de 0 a 23.";
    return {
      day: mxDay(new Date(now()), dayWord),
      hhmm: `${String(h).padStart(2, "0")}:${clock[2] ?? "00"}`,
    };
  }

  function assistantReply(text: string): { text: string; planId?: string } {
    const t = fold(text);

    // Respuesta a «¿cuál Luis?»: se retoma la petición original.
    if (ask) {
      const w = whoIs(t);
      if (w.one && !/recuerd|cobra|agenda|reagend/.test(t)) {
        const original = ask.text;
        ask = null;
        return assistantReply(`${original} ${w.one.alias}`);
      }
      ask = null;
    }

    // «Recuerda que el anticipo siempre es de $200»: una nota, no un recordatorio.
    const nota = /\b(?:recuerda|acuerdate|anota|apunta)\s+que\s+(.+)$/.exec(t);
    if (nota) {
      const raw = /\bque\s+(.+)$/i.exec(
        text.replace(/^.*?(recuerda|acuérdate|acuerdate|anota|apunta)/i, "$1"),
      );
      const fact = (raw?.[1] ?? nota[1] ?? "").trim().replace(/[.!]+$/, "");
      const w = whoIs(t);
      const subject = w.one?.alias ?? "Consultorio";
      const plan = proposePlan(
        [
          {
            n: 1,
            kind: "remember",
            summary: `Guardar: «${fact.charAt(0).toUpperCase()}${fact.slice(1)}»`,
            meta: {
              text: `${fact.charAt(0).toUpperCase()}${fact.slice(1)}.`,
              concept: subject,
            },
          },
        ],
        "assistant",
      );
      return {
        text: "Esto es lo que voy a guardar. No lo recuerdo hasta que lo apruebes.",
        planId: plan.id,
      };
    }

    // «Redacta un mensaje para Ana»: un borrador con la voz y el trato del alma.
    // Solo se muestra; no se envía nada hasta que ella lo apruebe.
    if (/\bredacta|\bborrador\b|como (le|les) (escribo|hablo)/.test(t)) {
      const who = whoIs(t).one;
      const name = who ? who.alias.split(" ")[0] : "tu paciente";
      return {
        text: `Así le escribiría a ${name}, con tu voz ${soul.voice} y trato de ${soul.treatment === "tu" ? "tú" : "usted"}: «${previewMessage(soul.voice, soul.treatment).replace("Ana", name as string)}» Es un borrador: no se envía nada sin tu «sí».`,
      };
    }

    if (/reagend|\bmueve\b|\bmover\b|cambia.*cita/.test(t)) {
      const w = whoIs(t);
      if (w.many) return askWhich(w.many, text);
      const r = rescheduleReply(text);
      if (r) return r;
    }

    // «Agenda a Ana López mañana a las 5 pm»: crea la cita, sin cobrarla.
    if (
      /\b(agenda|agendame|crea|programa)\b.*\bcita\b|\bagenda(?:le)?\s+a\b/.test(
        t,
      )
    ) {
      const w = whoIs(t);
      if (w.many) return askWhich(w.many, text);
      if (!w.one)
        return { text: "¿Para quién es la cita? Dime el nombre del paciente." };
      const when = parseWhen(t);
      if (typeof when === "string") {
        ask = { text };
        return { text: when };
      }
      const at = new Date(`${when.day}T${when.hhmm}:00-06:00`).toISOString();
      // «… y mándale su cobro»: la cita con su cobro en un solo paso.
      if (/\bcobr/.test(t)) return chargeNewReply(w.one, at);
      const plan = proposePlan(
        [
          {
            n: 1,
            kind: "event",
            summary: `Crear la cita de ${w.one.alias} · ${formatDateTime(at)}`,
            meta: { patientId: w.one.id, at },
          },
        ],
        "assistant",
      );
      return {
        text: `Te dejé la cita de ${w.one.alias} por aprobar. No se cobra hasta que me lo pidas.`,
        planId: plan.id,
      };
    }

    // «Cobra mis citas de hoy»: solo las que aún no tienen cobro. Nunca a quien ya pagó.
    if (/\bcobra\b|\bcobrales?\b|manda.*cobros?/.test(t)) {
      const list = todays();
      const drafts = list.filter((c) => c.status === "draft");
      // «Cóbrale a Ana la consulta de hoy» sin cita creada: cita y cobro hoy.
      const named = whoIs(t).one;
      if (named && !list.some((c) => c.patient.id === named.id)) {
        const hour = new Date(now() + 3_600_000);
        hour.setUTCMinutes(0, 0, 0);
        return chargeNewReply(named, hour.toISOString());
      }
      if (drafts.length === 0) {
        const paid = list.filter((c) => c.status === "verified");
        const waiting = list.filter((c) => c.status === "pending");
        if (list.length === 0)
          return { text: "Hoy no tienes citas. Dime «agenda a …» y la creo." };
        return {
          text: `Hoy tienes ${list.length} citas y ${paid.length} ya pagaron. ${
            waiting.length
              ? `Falta ${waiting.map((c) => c.patient.alias).join(" y ")}: su cobro ya está mandado. ¿Le recuerdo?`
              : "No hay nada por cobrar."
          }`,
        };
      }
      const plan = proposePlan(
        drafts.slice(0, 20).map((c, i) => ({
          n: i + 1,
          kind: "charge" as const,
          summary: `Mandar el cobro CoDi de ${formatMoney(c.amountMinor)} a ${c.patient.alias} (cita de las ${formatTime(c.appointmentAt)})`,
          meta: { chargeId: c.id },
        })),
        "assistant",
      );
      const total = drafts.reduce((n, c) => n + c.amountMinor, 0);
      return {
        text: `Hoy tienes ${list.length} citas: ${drafts.length} ${drafts.length === 1 ? "cobro" : "cobros"} CoDi, ${formatMoney(total)} en total. ¿Los mando?`,
        planId: plan.id,
      };
    }

    // «Recuérdale a Luis» / «recuérdales a quien falta»: solo a quien no ha pagado.
    if (/recuerdal|recuerd.*(falta|debe|pend)|\bfalta\b/.test(t)) {
      const w = whoIs(t);
      if (w.many) return askWhich(w.many, text);
      const unpaid = todays().filter((c) => c.status === "pending");
      let targets = unpaid;
      if (w.one) {
        const who = w.one;
        const own = todays().filter((c) => c.patient.id === who.id);
        targets = own.filter((c) => c.status === "pending");
        if (targets.length === 0)
          return {
            text: own.length
              ? `${who.alias} ya pagó. No le escribo.`
              : `${who.alias} no tiene cita hoy.`,
          };
      }
      if (targets.length === 0)
        return { text: "Todos pagaron hoy. No hay a quién recordarle." };
      const plan = proposePlan(
        targets.map((c, i) => ({
          n: i + 1,
          kind: "remind" as const,
          summary: `Recordarle a ${c.patient.alias} (•••• ${c.patient.phoneLast4}) su cobro de ${formatMoney(c.amountMinor)} de hoy`,
          meta: { chargeId: c.id },
        })),
        "assistant",
      );
      return {
        text: `Falta ${targets.map((c) => c.patient.alias).join(" y ")}. Le escribo solo a quien no ha pagado, hasta que lo apruebes.`,
        planId: plan.id,
      };
    }
    if (/hoy|van|cuant|como vamos/.test(t)) return { text: todaySummary() };
    if (/hola|buen/.test(t))
      return {
        text: "¡Hola! ¿Qué hacemos? Puedo cobrar tus citas de hoy, recordarle a quien falte, agendar o guardar un dato.",
      };
    return {
      text: "En la demo entiendo poco. Prueba «Cobra mis citas de hoy», «Recuérdale a Luis», «Recuerda que el anticipo siempre es de $200» o «Agenda a Ana López mañana a las 5 pm».",
    };
  }

  // ---- validación ---------------------------------------------------------

  type Draft = NonNullable<Account["draft"]>;
  const BOTH_DEPOSITS = "Elige un anticipo fijo o un porcentaje, no los dos.";
  function validateProfile(
    b: Record<string, unknown>,
    partial: boolean,
  ): Reply | Partial<Draft> {
    const out: Partial<Draft> = {};
    const str = (
      k: string,
      min: number,
      max: number,
      label: string,
    ): Reply | null => {
      if (b[k] === undefined)
        return partial || min === 0
          ? null
          : err(422, "unprocessable", `Falta ${label}.`);
      const v = b[k];
      if (typeof v !== "string" || v.trim().length < min || v.length > max) {
        return err(
          422,
          "unprocessable",
          `Revisa ${label} (${min} a ${max} letras).`,
        );
      }
      (out as Record<string, unknown>)[k] = v.trim();
      return null;
    };
    const e =
      str("name", 2, 60, "tu nombre") ??
      str("clinic", 2, 60, "el nombre del consultorio") ??
      str("holder", 2, 80, "el titular de la cuenta");
    if (e) return e;
    if (b.specialty !== undefined && b.specialty !== null) {
      if (typeof b.specialty !== "string" || b.specialty.length > 40) {
        return err(422, "unprocessable", "La especialidad es muy larga.");
      }
      out.specialty = b.specialty.trim();
    }
    if (b.priceMinor !== undefined || !partial) {
      const p = b.priceMinor;
      if (
        typeof p !== "number" ||
        !Number.isInteger(p) ||
        p < 100 ||
        p > 10_000_000
      ) {
        return err(422, "unprocessable", "El precio va de $1 a $100,000.");
      }
      out.priceMinor = p;
    }
    if (b.depositMinor !== undefined) {
      const d = b.depositMinor;
      if (typeof d !== "number" || !Number.isInteger(d) || d < 0) {
        return err(422, "unprocessable", "Revisa el anticipo.");
      }
      out.depositMinor = d;
    }
    if (b.depositPercent !== undefined) {
      const d = b.depositPercent;
      if (typeof d !== "number" || !Number.isInteger(d) || d < 0 || d > 90) {
        return err(
          422,
          "unprocessable",
          "El anticipo en porcentaje debe ser un número entero de 0 a 90.",
        );
      }
      out.depositPercent = d;
    }
    if ((out.depositMinor ?? 0) > 0 && (out.depositPercent ?? 0) > 0) {
      return err(422, "unprocessable", BOTH_DEPOSITS);
    }
    if (b.clabe !== undefined || !partial) {
      if (typeof b.clabe !== "string" || !checkClabe(b.clabe).ok) {
        return err(
          422,
          "unprocessable",
          "La CLABE no es válida. Revisa los 18 dígitos.",
        );
      }
      out.clabe = b.clabe;
    }
    return out;
  }

  const isReply = (x: unknown): x is Reply =>
    typeof x === "object" &&
    x !== null &&
    "status" in x &&
    typeof (x as Reply).status === "number";

  // ---- rutas --------------------------------------------------------------

  type Handler = (ctx: Ctx) => Reply;
  type Access = "public" | "any" | "operator";
  const routes: {
    method: string;
    re: RegExp;
    keys: string[];
    access: Access;
    h: Handler;
  }[] = [];
  function route(
    method: string,
    path: string,
    accessLevel: Access,
    h: Handler,
  ) {
    const keys: string[] = [];
    const re = new RegExp(
      `^${path.replace(/\{(\w+)\}/g, (_, k: string) => {
        keys.push(k);
        return "([^/]+)";
      })}$`,
    );
    routes.push({ method, re, keys, access: accessLevel, h });
  }

  // En producción el código por WhatsApp ya no abre nada (D19).
  const otpDisabled = (): Reply =>
    err(410, "otp_disabled", "Entra con Google.");
  route("POST", "/auth/otp", "public", otpDisabled);
  route("POST", "/auth/otp/verify", "public", otpDisabled);

  function openSession(phone: string, label: string): Reply {
    const a = account(phone);
    const s: MockSession = {
      id: `s-${++ids}`,
      phone,
      scope: a.active ? "operator" : "signup",
      ...(label ? { label } : {}),
      createdAt: iso(),
      lastUsedAt: iso(),
      revoked: false,
    };
    sessions.set(s.id, s);
    if (
      a.active &&
      ![...sessions.values()].some((x) => x.label === "iPad del consultorio")
    ) {
      sessions.set("s-ipad", {
        id: "s-ipad",
        phone,
        scope: "operator",
        label: "iPad del consultorio",
        createdAt: new Date(now() - 9 * 86_400_000).toISOString(),
        lastUsedAt: new Date(now() - 2 * 3_600_000).toISOString(),
        revoked: false,
      });
    }
    return ok(issue(s.id));
  }

  // Entrar con correo y contraseña (cuentas de prueba). Una sola credencial de
  // demostración; cualquier otra es 401, como en el servidor.
  route("GET", "/auth/methods", "public", () =>
    ok({ google: true, password: true }),
  );
  route("POST", "/auth/password", "public", ({ body }) => {
    const b = (body ?? {}) as {
      email?: unknown;
      password?: unknown;
      deviceLabel?: unknown;
    };
    const label = typeof b.deviceLabel === "string" ? b.deviceLabel : "";
    if (
      typeof b.email !== "string" ||
      typeof b.password !== "string" ||
      label.length > 60
    )
      return err(400, "bad_request", "Revisa el correo y la contraseña.");
    if (
      b.email.trim().toLowerCase() !== DEMO_EMAIL ||
      b.password !== DEMO_PASSWORD
    )
      return err(401, "unauthorized", "Correo o contraseña incorrectos.");
    return openSession("5512345678", label);
  });

  route("POST", "/auth/google/exchange", "public", ({ body }) => {
    const b = (body ?? {}) as {
      code?: unknown;
      verifier?: unknown;
      deviceLabel?: unknown;
    };
    const label = typeof b.deviceLabel === "string" ? b.deviceLabel : "";
    if (
      typeof b.code !== "string" ||
      !/^[A-Za-z0-9_-]{43}$/.test(b.code) ||
      typeof b.verifier !== "string" ||
      !/^[A-Za-z0-9._~-]{43,128}$/.test(b.verifier) ||
      label.length > 60
    ) {
      return err(400, "bad_request", "Revisa el código y el verificador.");
    }
    // Un código sirve una vez (como en el servidor real); el verificador solo
    // se valida de forma, no contra el challenge.
    const phone = googleCodes.get(b.code);
    googleCodes.delete(b.code);
    if (!phone)
      return err(401, "unauthorized", "El código no es válido o ya se usó.");
    return openSession(phone, label);
  });

  route("POST", "/auth/refresh", "public", ({ body }) => {
    const rt = (body as { refreshToken?: string })?.refreshToken ?? "";
    const entry = refresh.get(rt);
    if (!entry || entry.expiresAt <= now())
      return err(401, "unauthorized", "La sesión terminó.");
    if (entry.used) {
      // Reutilización: se revoca toda la familia.
      revoke(entry.sessionId);
      return err(401, "unauthorized", "La sesión terminó. Vuelve a entrar.");
    }
    const s = sessions.get(entry.sessionId);
    if (!s || s.revoked) return err(401, "unauthorized", "La sesión terminó.");
    entry.used = true;
    return ok(issue(s.id));
  });

  route("POST", "/auth/logout", "any", ({ session }) => {
    revoke((session as MockSession).id);
    return { status: 204 };
  });

  route("GET", "/auth/sessions", "any", ({ session }) => {
    const mine = session as MockSession;
    const items = [...sessions.values()]
      .filter((s) => s.phone === mine.phone && !s.revoked)
      .map((s) => ({
        id: s.id,
        scope: s.scope,
        ...(s.label ? { label: s.label } : {}),
        createdAt: s.createdAt,
        lastUsedAt: s.lastUsedAt,
        current: s.id === mine.id,
      }));
    return ok({ items });
  });

  route("DELETE", "/auth/sessions/{id}", "any", ({ session, params }) => {
    const s = sessions.get(params.id as string);
    if (!s || s.revoked || s.phone !== (session as MockSession).phone) {
      return err(404, "not_found", "Esa sesión ya no existe.");
    }
    revoke(s.id);
    return { status: 204 };
  });

  route("GET", "/signup/draft", "any", ({ session }) => {
    const a = account((session as MockSession).phone);
    if (a.active) return ok({ status: "activa", draft: null });
    const d = a.draft;
    const draft = d
      ? (({ clabe, ...rest }) => ({ ...rest, clabeMasked: masked(clabe) }))(d)
      : null;
    return ok({ status: "prospecto", draft });
  });

  route("PUT", "/signup/draft", "any", ({ session, body }) => {
    const a = account((session as MockSession).phone);
    if (a.active) return err(409, "conflict", "Este teléfono ya tiene cuenta.");
    const v = validateProfile((body ?? {}) as Record<string, unknown>, false);
    if (isReply(v)) return v;
    a.draft = {
      ...(v as Draft),
      depositMinor: (v as Partial<Draft>).depositMinor ?? 0,
      depositPercent: (v as Partial<Draft>).depositPercent ?? 0,
    };
    const { clabe, ...rest } = a.draft;
    return ok({ draft: { ...rest, clabeMasked: masked(clabe) } });
  });

  route("POST", "/signup/confirm", "any", ({ session }) => {
    const s = session as MockSession;
    const a = account(s.phone);
    if (a.active) return err(409, "conflict", "La cuenta ya está activa.");
    if (!a.draft) return err(409, "conflict", "Primero llena tus datos.");
    a.profile = { ...a.draft };
    a.active = true;
    chargeProfile = a.profile;
    // Una cuenta nueva empieza vacía: sin pacientes, cobros, planes ni memoria.
    // Solo el acceso de demostración trae el consultorio de ejemplo.
    for (const list of [db.patients, db.charges, db.plans, db.chat, db.memory])
      list.length = 0;
    soul = { ...SOUL_DEFAULTS, updatedAt: null };
    inbound.clear();
    scenarioArmed = false;
    a.bank = { status: "por-registrar", updatedAt: iso(), run: 0 };
    for (const x of sessions.values())
      if (x.phone === s.phone && x.scope === "signup") x.scope = "operator";
    // La primera vez el banco rechaza (titular y CLABE no coinciden): así se
    // ve el reintento. Con el segundo intento queda activa.
    runBank(a, true);
    return ok(me(s));
  });

  route("GET", "/me", "operator", ({ session }) =>
    ok(me(session as MockSession)),
  );

  route("PATCH", "/me", "operator", ({ session, body }) => {
    const s = session as MockSession;
    const b = { ...((body ?? {}) as Record<string, unknown>) };
    if (Object.keys(b).length === 0)
      return err(422, "unprocessable", "No hay cambios.");
    if ("unconfirmedAlertHours" in b) {
      const h = b.unconfirmedAlertHours;
      if (h !== 0 && h !== 1 && h !== 2 && h !== 3)
        return err(
          422,
          "unprocessable",
          "El aviso de citas sin confirmar es 0 (apagado), 1, 2 o 3 horas antes.",
        );
      unconfirmedAlertHours = h;
      delete b.unconfirmedAlertHours;
      // Solo el aviso: no reescribe el perfil.
      if (Object.keys(b).length === 0) return ok(me(s));
    }
    const v = validateProfile(b, true);
    if (isReply(v)) return v;
    const a = account(s.phone);
    const p = (a.profile ?? { ...demoProfile }) as DemoProfile;
    const changes = v as Partial<Draft>;
    if (b.specialty === null) p.specialty = undefined;
    // Mandar uno mayor que 0 sin el otro pone el otro en 0 (como el servidor).
    if ((changes.depositMinor ?? 0) > 0 && changes.depositPercent === undefined)
      changes.depositPercent = 0;
    if ((changes.depositPercent ?? 0) > 0 && changes.depositMinor === undefined)
      changes.depositMinor = 0;
    const merged = { ...p, ...changes };
    a.profile = merged;
    chargeProfile = merged;
    if (changes.clabe || changes.holder) {
      a.bank = { status: "por-registrar", updatedAt: iso(), run: a.bank.run };
      runBank(a, false);
    }
    return ok(me(s));
  });

  route("POST", "/me/bank/retry", "operator", ({ session }) => {
    const s = session as MockSession;
    const a = account(s.phone);
    if (a.bank.status === "rechazada") {
      a.bank.status = "por-registrar";
      a.bank.reason = undefined;
      a.bank.updatedAt = iso();
      runBank(a, false);
      return ok(me(s), 202);
    }
    // En fila o en curso: 202 sin cambiar nada.
    if (["por-registrar", "registrando", "pendiente"].includes(a.bank.status))
      return ok(me(s), 202);
    return err(
      409,
      "conflict",
      "Esta cuenta no se puede reintentar: ya está activa o en revisión manual.",
    );
  });

  route("GET", "/charges", "operator", ({ query }) => {
    const list = db.charges
      .filter((c) => {
        const day = mxDay(new Date(c.appointmentAt));
        if (query.from && day < query.from) return false;
        if (query.to && day > query.to) return false;
        if (query.status && c.status !== query.status) return false;
        return true;
      })
      .sort((a, b) => b.appointmentAt.localeCompare(a.appointmentAt));
    return ok(paginate(list, query));
  });

  route("GET", "/charges/{id}", "operator", ({ params }) => {
    const c = db.charges.find((x) => x.id === params.id);
    return c ? ok(c) : err(404, "not_found", "Ese cobro no existe.");
  });

  route("POST", "/charges/{id}/cancel", "operator", ({ params }) => {
    const c = db.charges.find((x) => x.id === params.id);
    if (!c) return err(404, "not_found", "Ese cobro no existe.");
    const why = cancelProblem(c);
    if (why) return err(409, "conflict", why);
    if (workerMs > 0) {
      // El worker no alcanzó la espera del api: 202 con el cobro como está.
      const before = { ...c };
      later(workerMs, () => {
        if (!cancelProblem(c)) setChargeStatus(c, "cancelled");
      });
      return ok(before, 202);
    }
    setChargeStatus(c, "cancelled");
    return ok(c);
  });

  route("GET", "/plans", "operator", ({ query }) => {
    expirePlans();
    const list = db.plans.filter(
      (p) => !query.status || p.status === query.status,
    );
    return ok(paginate(list, query));
  });

  route("POST", "/plans", "operator", ({ body }) => {
    const steps = (body as { steps?: unknown })?.steps;
    if (!Array.isArray(steps) || steps.length < 1 || steps.length > 20) {
      return err(422, "unprocessable", "El plan necesita de 1 a 20 pasos.");
    }
    // Mismos formatos que el api real (parseOperation): Cobrar/Cita, Recordar,
    // Asistencia. Un paso inválido rechaza todo con 422 y dice cuál.
    const parsed: NewStep[] = [];
    const missing: NonNullable<Plan["missing"]> = [];
    for (const [i, raw] of steps.entries()) {
      const bad = (why: string) =>
        err(422, "unprocessable", `Paso ${i + 1}: ${why}`);
      if (typeof raw !== "string" || raw.length > 300)
        return bad("no lo entiendo.");
      const text = raw.trim();
      const cobro = /^(?:cobrar|cita)\s+(.+)$/i.exec(text);
      const recordar = /^recordar\s+(\S+)\s*\|\s*(\S+)$/i.exec(text);
      const asistencia = /^asistencia\s+(\S+)\s*\|\s*(\S+)$/i.exec(text);
      const cancelar = /^cancelar\s+(\S+)$/i.exec(text);
      const mover = /^mover\s+(\S+)\s*\|\s*(\S+)$/i.exec(text);
      const mensaje = /^mensaje\s+(\d{10})\s*\|\s*([\s\S]+)$/i.exec(text);
      if (cobro) {
        const [
          who = "",
          amount = "",
          when = "",
          concept = "Consulta",
          extra = "",
        ] = (cobro[1] ?? "").split("|").map((v) => v.trim());
        // «anticipo 30%» o «anticipo 200»: el anticipo de este cobro.
        const ant = /^anticipo\s+(\d+(?:\.\d{1,2})?)\s*(%)?$/i.exec(extra);
        const known = /^(sin anticipo|ya pas[oó])$/i.test(extra);
        if (extra && !ant && !known)
          return bad("el anticipo va como «anticipo 30%» o «anticipo 200».");
        const pesos = Number(amount.replace(/^\$/, ""));
        if (
          !who ||
          !(pesos > 0) ||
          Number.isNaN(Date.parse(when)) ||
          concept.length < 1 ||
          concept.length > 40
        )
          return bad("revisa el cobro (nombre | monto | fecha | concepto).");
        const hits = db.patients.filter((p) =>
          fold(p.alias).includes(fold(who)),
        );
        const exact = hits.filter((p) => fold(p.alias) === fold(who));
        const patient = exact.length === 1 ? exact[0] : hits[0];
        if (hits.length === 0)
          missing.push({
            query: who,
            reason: "No lo encontré en tus pacientes.",
          });
        else if (!exact.length && hits.length > 1)
          missing.push({
            query: who,
            reason: `Hay ${hits.length} pacientes con ese nombre; escribe el nombre completo.`,
          });
        else if (patient && !patient.consent)
          missing.push({
            query: who,
            reason: "No tiene consentimiento para mensajes y cobros.",
          });
        else if (patient) {
          const amountMinor = Math.round(pesos * 100);
          const n = ant ? Number(ant[1]) : 0;
          const depositMinor = !ant
            ? 0
            : ant[2]
              ? depositFor(amountMinor, { depositMinor: 0, depositPercent: n })
              : Math.round(n * 100) < amountMinor
                ? Math.round(n * 100)
                : 0;
          parsed.push({
            n: parsed.length + 1,
            kind: "chargeNew",
            summary: `Cobrar ${formatMoney(amountMinor)} a ${patient.alias} · cita ${formatDateTime(when)} · ${concept}`,
            meta: {
              patientId: patient.id,
              amountMinor,
              at: new Date(when).toISOString(),
              concept,
              ...(depositMinor > 0 ? { depositMinor } : {}),
            },
          });
        }
      } else if (recordar) {
        const c = db.charges.find((x) => x.id === recordar[1]);
        const at = Date.parse(recordar[2] ?? "");
        if (!c) return bad("no encuentro ese cobro.");
        if (Number.isNaN(at) || at <= now())
          return bad("la fecha del recordatorio ya pasó.");
        parsed.push({
          n: parsed.length + 1,
          kind: "remind",
          summary: `Recordarle a ${c.patient.alias} (•••• ${c.patient.phoneLast4}) su pago · ${formatDateTime(new Date(at).toISOString())}`,
          meta: { chargeId: c.id, at: new Date(at).toISOString() },
        });
      } else if (cancelar) {
        const c = db.charges.find((x) => x.id === cancelar[1]);
        if (!c) return bad("no encuentro ese cobro.");
        const why = cancelProblem(c);
        if (why) return bad(why);
        parsed.push({
          n: parsed.length + 1,
          kind: "cancel",
          summary: `🚫 Cancelar el cobro de *${c.patient.alias}* · ${formatDateTime(c.appointmentAt)} · ${formatMoney(c.amountMinor)}`,
          meta: { chargeId: c.id },
        });
      } else if (asistencia) {
        const c = db.charges.find((x) => x.id === asistencia[1]);
        const value = ATTENDANCE_WORDS[fold(asistencia[2] ?? "")];
        if (!c) return bad("no encuentro ese cobro.");
        if (!value) return bad("usa asistio, falto o cancelada.");
        parsed.push({
          n: parsed.length + 1,
          kind: "attendance",
          summary: `${c.patient.alias}: ${ATTENDANCE_DONE[value]} a su cita de las ${formatTime(c.appointmentAt)}`,
          meta: { chargeId: c.id, attendance: value },
        });
      } else if (mover) {
        const id = mover[1] as string;
        const when = mover[2] as string;
        if (!ISO_WITH_OFFSET.test(when) || Number.isNaN(Date.parse(when)))
          return bad(
            "la fecha debe ser AAAA-MM-DDThh:mm con zona, por ejemplo 2026-12-17T12:00:00-06:00.",
          );
        const c = db.charges.find((x) => x.id === id);
        const why = moveProblem(c, Date.parse(when), now());
        if (why) return bad(why);
        const dup = parsed.some(
          (x) => x.kind === "move" && x.meta?.chargeId === id,
        );
        if (dup) return bad("esa cita ya se mueve en este plan.");
        const target = c as Charge;
        const at = new Date(when).toISOString();
        parsed.push({
          n: parsed.length + 1,
          kind: "move",
          summary: `Mover la cita de ${target.patient.alias} (${formatDateTime(target.appointmentAt)}) al ${formatDateTime(at)}`,
          meta: { chargeId: target.id, at },
        });
      } else if (mensaje) {
        const phone = mensaje[1] as string;
        const body = (mensaje[2] as string).trim();
        if (body.length > MESSAGE_MAX)
          return bad(`el mensaje pasa de ${MESSAGE_MAX} caracteres.`);
        const patient = db.patients.find((p) => p.phone === phone);
        const why = messageProblem(
          patient && { ...patient, lastInboundAt: inbound.get(patient.id) },
          now(),
          messagesEnabled,
        );
        if (why) return bad(why);
        const p = patient as Patient;
        const sent = parsed.filter((x) => x.kind === "message");
        if (sent.some((x) => x.meta?.phone === phone))
          return bad("ya le escribes a ese paciente en este plan.");
        if (sent.length >= MESSAGES_PER_PLAN)
          return bad(`máximo ${MESSAGES_PER_PLAN} mensajes por plan.`);
        parsed.push({
          n: parsed.length + 1,
          kind: "message",
          summary: `Escribirle a ${p.alias}: «${body}»`,
          meta: { phone, text: body },
        });
      } else return bad("no lo entiendo.");
    }
    if (parsed.length === 0)
      return err(
        422,
        "unprocessable",
        `No pude preparar ningún cobro. ${missing.map((m) => `${m.query}: ${m.reason}`).join(" ")}`,
      );
    return ok(proposePlan(parsed, "app", missing), 201);
  });

  route("GET", "/plans/{id}", "operator", ({ params }) => {
    expirePlans();
    const p = db.plans.find((x) => x.id === params.id);
    return p ? ok(p) : err(404, "not_found", "Ese plan no existe.");
  });

  route("POST", "/plans/{id}/approve", "operator", ({ params, body }) => {
    expirePlans();
    const p = db.plans.find((x) => x.id === params.id);
    if (!p) return err(404, "not_found", "Ese plan no existe.");
    if (p.status !== "pending")
      return err(
        409,
        "conflict",
        "El plan venció, ya se aprobó o fue reemplazado.",
      );
    const wanted = (body as { steps?: unknown } | null)?.steps;
    if (
      wanted !== undefined &&
      (!Array.isArray(wanted) ||
        wanted.some((n) => !Number.isInteger(n) || n < 1))
    ) {
      return err(400, "bad_request", "Pasos inválidos.");
    }
    const chosen = new Set(
      (wanted as number[] | undefined) ?? p.steps.map((s) => s.n),
    );
    const run = () => {
      for (const step of p.steps) {
        if (step.state !== "pending") continue;
        if (chosen.has(step.n)) executeStep(step);
        else step.state = "skipped";
      }
      setPlanStatus(p, "done");
    };
    if (workerMs > 0) {
      // Pasos en cola: el plan sigue `pending` hasta que llegue plan.updated.
      if (approving.has(p.id))
        return err(409, "conflict", "Ese plan ya se está ejecutando.");
      approving.add(p.id);
      later(workerMs, () => {
        approving.delete(p.id);
        run();
      });
      return ok({ plan: structuredClone(p) });
    }
    run();
    return ok({ plan: p });
  });

  route("POST", "/plans/{id}/reject", "operator", ({ params }) => {
    expirePlans();
    const p = db.plans.find((x) => x.id === params.id);
    if (!p) return err(404, "not_found", "Ese plan no existe.");
    if (p.status !== "pending")
      return err(409, "conflict", "Ese plan ya no está pendiente.");
    for (const s of p.steps) if (s.state === "pending") s.state = "skipped";
    setPlanStatus(p, "rejected");
    releasePatientMove(p);
    return { status: 204 };
  });

  route("GET", "/chat/messages", "operator", ({ query }) =>
    ok(paginate(db.chat, query)),
  );

  route("POST", "/chat/messages", "operator", ({ body }) => {
    const b = (body ?? {}) as { text?: unknown; clientId?: unknown };
    if (
      typeof b.text !== "string" ||
      b.text.trim().length < 1 ||
      b.text.length > 2000
    ) {
      return err(
        422,
        "unprocessable",
        "Escribe un mensaje (hasta 2000 letras).",
      );
    }
    const clientId = typeof b.clientId === "string" ? b.clientId : null;
    const seen = clientId ? chatClientIds.get(clientId) : undefined;
    if (seen) return ok(seen, 202);
    const msg: ChatMessage = {
      id: `m${++ids}`,
      role: "operadora",
      channel: "app",
      text: b.text.trim(),
      status: "queued",
      at: iso(),
    };
    db.chat.unshift(msg);
    if (clientId) chatClientIds.set(clientId, msg);
    const text = msg.text;
    // Demo: un mensaje con «#falla» queda como «failed» (el worker no pudo con
    // él) y no trae respuesta; así se ve «Reintentar» en el modo demo.
    if (/#falla/i.test(text)) {
      later(1200, () => {
        msg.status = "failed";
        publish("chat.message", { messageId: msg.id, role: "operadora" });
      });
      return ok({ ...msg }, 202);
    }
    later(1200, () => {
      msg.status = "done";
      const r = assistantReply(text);
      const reply: ChatMessage = {
        id: `m${++ids}`,
        role: "asistente",
        channel: "app",
        text: r.text,
        at: iso(),
        ...(r.planId ? { planId: r.planId } : {}),
      };
      db.chat.unshift(reply);
      publish("chat.message", { messageId: reply.id, role: "asistente" });
      notify(
        { type: "chat.message", messageId: reply.id },
        "En Corto",
        reply.text.length > 120 ? `${reply.text.slice(0, 117)}…` : reply.text,
      );
    });
    return ok({ ...msg }, 202);
  });

  route("GET", "/payments", "operator", ({ query }) => {
    const list = db.charges
      .filter((c) => c.status === "verified" && c.verifiedAt)
      .filter((c) => {
        const day = mxDay(new Date(c.verifiedAt as string));
        return (
          !(query.from && day < query.from) && !(query.to && day > query.to)
        );
      })
      .sort((a, b) =>
        (b.verifiedAt as string).localeCompare(a.verifiedAt as string),
      )
      .map((c) => ({
        chargeId: c.id,
        alias: c.patient.alias,
        amountMinor: c.amountMinor,
        concept: c.concept,
        verifiedAt: c.verifiedAt as string,
      }));
    return ok(paginate(list, query));
  });

  route("GET", "/patients", "operator", ({ query }) => {
    const q = fold(query.q ?? "").trim();
    const digits = q.replace(/\D/g, "");
    const list = db.patients
      .filter(
        (p) =>
          !q ||
          fold(p.alias).includes(q) ||
          (digits.length >= 3 && p.phone.includes(digits)),
      )
      .sort((a, b) => a.alias.localeCompare(b.alias, "es"));
    return ok(paginate(list, query));
  });

  route("POST", "/patients", "operator", ({ body }) => {
    const list = (body as { patients?: unknown })?.patients;
    if (!Array.isArray(list) || list.length < 1 || list.length > 200) {
      return err(422, "unprocessable", "Agrega de 1 a 200 pacientes.");
    }
    let saved = 0;
    let skipped = 0;
    for (const raw of list) {
      const p = raw as { alias?: unknown; phone?: unknown; consent?: unknown };
      if (
        typeof p.alias !== "string" ||
        !p.alias.trim() ||
        p.alias.length > 80
      ) {
        return err(422, "unprocessable", "Cada paciente necesita un nombre.");
      }
      if (typeof p.phone !== "string" || !/^\d{10}$/.test(p.phone)) {
        return err(
          422,
          "unprocessable",
          `El teléfono de ${p.alias} debe tener 10 dígitos.`,
        );
      }
      if (typeof p.consent !== "boolean")
        return err(422, "unprocessable", "Falta el consentimiento.");
      if (db.patients.some((x) => x.phone === p.phone)) {
        skipped++;
        continue;
      }
      db.patients.push({
        id: patientId(++ids),
        alias: p.alias.trim(),
        phone: p.phone,
        consent: p.consent,
        reminders: p.consent,
      });
      saved++;
    }
    return ok({ saved, skipped });
  });

  route("GET", "/patients/{id}", "operator", ({ params }) => {
    const p = db.patients.find((x) => x.id === params.id);
    if (!p) return err(404, "not_found", "Ese paciente no existe.");
    const charges = db.charges
      .filter((c) => c.patient.id === p.id)
      .sort((a, b) => b.appointmentAt.localeCompare(a.appointmentAt))
      .slice(0, 50);
    return ok({
      ...p,
      charges,
      stats: {
        verifiedPayments: charges.filter((c) => c.status === "verified").length,
        missed: charges.filter((c) => c.attendance === "missed").length,
      },
    });
  });

  route("GET", "/agenda", "operator", ({ query }) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(query.day ?? ""))
      return err(400, "bad_request", "Falta el día.");
    const items = db.charges
      .filter((c) => mxDay(new Date(c.appointmentAt)) === query.day)
      .sort((a, b) => a.appointmentAt.localeCompare(b.appointmentAt));
    return ok({ day: query.day as string, items });
  });

  route("GET", "/soul", "operator", () => ok({ ...soul }));

  route("PUT", "/soul", "operator", ({ body }) => {
    const b = (body ?? {}) as Record<string, unknown>;
    if (!["cercana", "formal", "directa"].includes(b.voice as string))
      return err(
        400,
        "bad_request",
        "La voz debe ser cercana, formal o directa.",
      );
    if (b.treatment !== "tu" && b.treatment !== "usted")
      return err(400, "bad_request", "El trato debe ser tu o usted.");
    if (typeof b.introduction !== "string" || typeof b.rules !== "string")
      return err(400, "bad_request", "Faltan la presentación y las reglas.");
    const v = validateSoul({
      voice: b.voice as Soul["voice"],
      treatment: b.treatment,
      introduction: b.introduction,
      rules: b.rules,
    });
    if (!v.ok)
      return err(
        400,
        "bad_request",
        v.errors.introduction ??
          v.errors.rules ??
          `Revisa la presentación (${SOUL_LIMITS.introduction}) y las reglas (${SOUL_LIMITS.rules}).`,
      );
    soul = { ...v.value, updatedAt: iso() };
    return ok({ ...soul });
  });

  route("GET", "/memory", "operator", () =>
    ok({ available: true, items: db.memory }),
  );

  route("DELETE", "/memory/{id}", "operator", ({ params }) => {
    const i = db.memory.findIndex((f) => f.id === params.id);
    if (i === -1) return err(404, "not_found", "Ese dato ya no está.");
    db.memory.splice(i, 1);
    return { status: 204 };
  });

  route("GET", "/connections", "operator", () =>
    ok({ available: true, items: db.connections }),
  );

  route(
    "POST",
    "/connections/{provider}/connect",
    "operator",
    ({ params, body, session }) => {
      const c = db.connections.find((x) => x.provider === params.provider);
      if (!c) return err(404, "not_found", "Esa conexión no existe.");
      const returnTo = (body as { return?: unknown } | null)?.return;
      if (returnTo !== "web" && returnTo !== "app" && returnTo !== "app-link")
        return err(
          400,
          "bad_request",
          "Falta a dónde regresar: return debe ser web, app o app-link.",
        );
      if (c.state === "active")
        return err(409, "conflict", "Ya está conectada.");
      const req: OAuthRequest = {
        state: token(),
        binding: token(),
        sessionId: (session as MockSession).id,
        provider: c.provider,
        returnTo,
        status: "open",
        expiresAt: now() + 10 * 60_000,
      };
      oauth.set(req.state, req);
      return ok({
        url: `https://accounts.example.test/mock-google?state=${req.state}`,
        binding: req.binding,
        expiresAt: new Date(req.expiresAt).toISOString(),
      });
    },
  );

  route(
    "POST",
    "/connections/{provider}/complete",
    "operator",
    ({ params, body, session }) => {
      const c = db.connections.find((x) => x.provider === params.provider);
      if (!c) return err(404, "not_found", "Esa conexión no existe.");
      const b = (body ?? {}) as Record<string, unknown>;
      const ok43 = (v: unknown): v is string =>
        typeof v === "string" && v.length === 43;
      if (!ok43(b.state) || !ok43(b.ticket) || !ok43(b.binding))
        return err(
          400,
          "bad_request",
          "Faltan state, ticket o binding (43 caracteres cada uno).",
        );
      const req = oauth.get(b.state);
      const fresh =
        req &&
        req.provider === c.provider &&
        req.sessionId === (session as MockSession).id &&
        req.status === "returned" &&
        req.ticket === b.ticket &&
        req.binding === b.binding &&
        now() - (req.returnedAt ?? 0) <= COMPLETE_WINDOW_MS &&
        req.expiresAt + COMPLETE_WINDOW_MS > now();
      if (!req || !fresh)
        return err(
          422,
          "unprocessable",
          "La autorización venció, ya se usó o no es de esta sesión. Vuelve a empezar.",
        );
      if (c.state === "active")
        return err(409, "conflict", "Ya está conectada.");
      req.status = "done";
      c.state = "active";
      c.account = "so•••@gmail.com";
      c.connectedAt = iso();
      return ok({ connection: { ...c } });
    },
  );

  route(
    "POST",
    "/connections/{provider}/disconnect",
    "operator",
    ({ params }) => {
      const c = db.connections.find((x) => x.provider === params.provider);
      if (c?.state !== "active")
        return err(409, "conflict", "No estaba conectada.");
      c.state = "closing";
      later(1500, () => {
        c.state = "disconnected";
        c.account = undefined;
        c.connectedAt = undefined;
      });
      return ok({ state: "closing" }, 202);
    },
  );

  route("POST", "/devices", "operator", ({ body }) => {
    const b = (body ?? {}) as { expoToken?: unknown; platform?: unknown };
    if (
      typeof b.expoToken !== "string" ||
      !/^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]{10,200}\]$/.test(
        b.expoToken,
      ) ||
      !["ios", "android", "web"].includes(b.platform as string)
    ) {
      return err(422, "unprocessable", "Token de push inválido.");
    }
    const existing = [...devices.values()].find((d) => d.token === b.expoToken);
    if (existing)
      return ok(
        {
          id: existing.id,
          platform: existing.platform,
          createdAt: existing.createdAt,
        },
        201,
      );
    const d = {
      id: `d-${++ids}`,
      platform: b.platform as Device["platform"],
      createdAt: iso(),
      token: b.expoToken,
    };
    devices.set(d.id, d);
    return ok({ id: d.id, platform: d.platform, createdAt: d.createdAt }, 201);
  });

  route("DELETE", "/devices/{id}", "operator", ({ params }) =>
    devices.delete(params.id as string)
      ? { status: 204 }
      : err(404, "not_found", "Ese dispositivo no existe."),
  );

  route("GET", "/notifications/preferences", "operator", () =>
    ok({ ...db.prefs }),
  );

  route("PATCH", "/notifications/preferences", "operator", ({ body }) => {
    const b = (body ?? {}) as Record<string, unknown>;
    const keys = Object.keys(b);
    if (
      keys.length === 0 ||
      keys.some((k) => !(k in db.prefs) || typeof b[k] !== "boolean")
    ) {
      return err(422, "unprocessable", "Preferencias inválidas.");
    }
    Object.assign(db.prefs, b);
    return ok({ ...db.prefs });
  });

  // ---- transporte ---------------------------------------------------------

  const SIGNUP_PATHS = /^\/(signup\/|auth\/logout$|auth\/sessions)/;

  function dispatch(
    method: string,
    path: string,
    query: Record<string, string>,
    body: unknown,
    auth: string | null,
  ): Reply {
    if (unavailable)
      return {
        ...err(503, "unavailable", "No disponible."),
        headers: { "retry-after": "60" },
      };
    const matches = routes.filter((r) => r.re.test(path));
    if (matches.length === 0) return err(404, "not_found", "No existe.");
    const r = matches.find((x) => x.method === method);
    if (!r) return err(405, "method_not_allowed", "Método no permitido.");
    const m = r.re.exec(path) as RegExpExecArray;
    const params: Record<string, string> = {};
    r.keys.forEach((k, i) => {
      params[k] = decodeURIComponent(m[i + 1] as string);
    });
    let session: MockSession | null = null;
    if (r.access !== "public") {
      session = authenticate(auth);
      if (!session)
        return err(401, "unauthorized", "Tu sesión terminó. Vuelve a entrar.");
      if (session.scope === "signup" && !SIGNUP_PATHS.test(path)) {
        return err(403, "signup_required", "Primero termina tu alta.");
      }
    }
    return r.h({ params, query, body, session });
  }

  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

  async function fetch(request: Request): Promise<Response> {
    if (latency) await wait(latency);
    const [rawPath = "", qs = ""] = request.url
      .slice(opts.baseUrl.length)
      .split("?");
    const text =
      request.method === "GET" || request.method === "DELETE"
        ? ""
        : await request.text();
    let body: unknown = null;
    if (text) {
      try {
        body = JSON.parse(text);
      } catch {
        return json(err(400, "bad_request", "JSON inválido."));
      }
    }
    return json(
      dispatch(
        request.method,
        rawPath,
        parseQuery(qs),
        body,
        request.headers.get("authorization"),
      ),
    );
  }

  function json(r: Reply): Response {
    if (r.status === 204) return new Response(null, { status: 204 });
    return new Response(JSON.stringify(r.body ?? null), {
      status: r.status,
      headers: { "content-type": "application/json", ...r.headers },
    });
  }

  /**
   * Guion del paciente simulado (una vez, al abrir la app): Valeria te escribe y
   * después pide mover su cita. El «mover cita» es un plan de paciente que
   * convive con el plan pendiente de la operadora (no lo reemplaza).
   */
  function armScenario() {
    if (!scenarioArmed) return;
    scenarioArmed = false;
    const charge = db.charges.find(
      (c) => c.id === "c-hoy-12" && c.attendance === "scheduled",
    );
    if (!charge) return;
    later(7000, () => {
      if (charge.patient.id) patientWrites(charge.patient.id);
      patientAlert(charge.id, "patient_message");
    });
    later(14000, () => patientRequestsMove(charge.id));
    // D29: el CoDi de Luis vence sin pagarse; ella decide recordarle o cancelarlo.
    later(21_000, () => {
      const luis = pendingLuis();
      if (luis && luis.status === "pending")
        patientAlert(luis.id, "payment_unanswered");
    });
    // D30: una invitación sin contestar a unas horas de la cita; el equipo
    // avisa (alerta + mensaje en el chat sin segundo push) si ella lo dejó prendido.
    later(28_000, () => {
      const c = db.charges.find((x) => x.id === "c-sin-confirmar");
      if (c) unconfirmedAppointment(c);
    });
  }

  /** Lo que hace el worker con una cita sin confirmar (D30), si el aviso está prendido. */
  function unconfirmedAppointment(c: Charge) {
    if (unconfirmedAlertHours === 0 || c.status !== "offered") return;
    patientAlert(c.id, "appointment_unconfirmed", undefined, {
      alias: c.patient.alias,
      appointmentAt: c.appointmentAt,
    });
    const msg: ChatMessage = {
      id: `m${++ids}`,
      role: "asistente",
      channel: "app",
      text: `⏰ ${c.patient.alias} no ha confirmado su cita de mañana a las ${formatTime(c.appointmentAt)}. Le mandé un recordatorio por WhatsApp para que confirme.\n¿Le recuerdo, liberas el espacio o la dejas así? Respóndeme «recuérdale», «libera el espacio» o «déjala así».`,
      at: iso(),
    };
    db.chat.unshift(msg);
    // `push: false`: el aviso de arriba ya mandó su push; este no manda otro.
    publish("chat.message", {
      messageId: msg.id,
      role: "asistente",
      push: false,
    });
  }

  /** El paciente pide mover su cita (a mañana a la misma hora, si no se da otra). */
  function patientRequestsMove(chargeId: string, at?: string): Plan | null {
    const c = db.charges.find((x) => x.id === chargeId);
    if (c?.attendance !== "scheduled") return null;
    const to =
      at ?? new Date(Date.parse(c.appointmentAt) + 86_400_000).toISOString();
    if (c.patient.id) patientWrites(c.patient.id);
    const plan = proposePlan(
      [
        {
          n: 1,
          kind: "move",
          summary: `${c.patient.alias} pide mover su cita del ${formatDateTime(c.appointmentAt)} al ${formatDateTime(to)}`,
          meta: {
            chargeId: c.id,
            at: to,
            from: c.appointmentAt,
            patientRequest: true,
          },
        },
      ],
      "patient",
    );
    patientAlert(c.id, "move_requested", plan.id);
    return plan;
  }

  /** GET /events como flujo text/event-stream simulado. */
  const sseFetch: SseFetch = async (url, init) => {
    if (latency) await wait(latency);
    if (!url.endsWith("/events")) throw new Error("mock: solo /events");
    const session = authenticate(init.headers.authorization ?? null);
    if (!session)
      return { ok: false, status: 401, body: null } satisfies SseResponse;
    const encoder = new TextEncoder();
    const queue: Uint8Array[] = [];
    let wake: (() => void) | null = null;
    let closed = false;
    const push = (s: string) => {
      queue.push(encoder.encode(s));
      wake?.();
    };
    const send = (e: AppEvent) =>
      push(`id: ${e.id}\nevent: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`);
    const last = Number(init.headers["last-event-id"] ?? Number.NaN);
    if (Number.isFinite(last)) {
      const first = events[0];
      if (first && last < Number(first.id) - 1)
        push(`id: ${seq}\nevent: reset\ndata: {}\n\n`);
      else for (const e of events) if (Number(e.id) > last) send(e);
    }
    subscribers.add(send);
    armScenario();
    const close = () => {
      closed = true;
      subscribers.delete(send);
      wake?.();
    };
    init.signal.addEventListener("abort", close);
    const reader: StreamReader = {
      async read() {
        while (queue.length === 0 && !closed) {
          await new Promise<void>((r) => {
            wake = r;
          });
          wake = null;
        }
        const value = queue.shift();
        return value ? { done: false, value } : { done: true };
      },
      cancel: close,
    };
    return { ok: true, status: 200, body: { getReader: () => reader } };
  };

  return {
    fetch,
    sseFetch,
    /** Para pruebas: publica un evento como lo haría el backend. */
    publish,
    /** Para pruebas: cada evento publicado (lo que llega por /events). */
    onEvent(listener: (e: AppEvent) => void): () => void {
      subscribers.add(listener);
      return () => subscribers.delete(listener);
    },
    /** Pushes simulados (la app los muestra como notificación local). */
    onPush(listener: (p: MockPush) => void): () => void {
      pushListeners.add(listener);
      return () => pushListeners.delete(listener);
    },
    /** Para pruebas y la demo: manda un push como el worker. */
    notify,
    /** Demo y pruebas: el paciente pide mover su cita (plan `patient` + aviso). */
    patientRequestsMove,
    /** Demo y pruebas: un `patient.alert` como el del flujo de cita. */
    patientAlert,
    /** Demo y pruebas: el paciente le escribe al consultorio (abre su ventana de 24 h). */
    patientWrites,
    /**
     * Simula a Google y el navegador: dada la `url` de `connect`, devuelve la
     * URL de vuelta fija (`encorto://conexion?…`) para el resultado elegido.
     */
    authorize(
      url: string,
      outcome: "autorizado" | "cancelado" | "vencido",
    ): string {
      const state = /[?&]state=([^&]+)/.exec(url)?.[1] ?? "";
      const req = oauth.get(state);
      const base = {
        web: `${OAUTH_ORIGIN}/app/#`,
        app: "encorto://conexion?",
        "app-link": `${OAUTH_ORIGIN}/app/conexion#`,
      }[req?.returnTo ?? "app"];
      const common = `proveedor=${req?.provider ?? "google-calendar"}`;
      if (!req || outcome === "vencido") {
        if (req) req.status = "done";
        return `${base}conexion=vencido&${common}`;
      }
      if (outcome === "cancelado") {
        req.status = "done";
        return `${base}conexion=cancelado&${common}`;
      }
      req.ticket = token();
      req.status = "returned";
      req.returnedAt = now();
      return `${base}conexion=autorizado&${common}&state=${req.state}&ticket=${req.ticket}`;
    },
    /**
     * Demo y pruebas: el código de un solo uso que dejaría Google. Un teléfono
     * que termina en 0000 es una cuenta nueva (alcance `signup`).
     */
    googleCode: mintGoogleCode,
    /** Demo y pruebas: la URL `encorto://login?…` con que vuelve el navegador. */
    googleReturn(result: "operator" | "signup" | GoogleLoginError): string {
      if (result === "operator" || result === "signup") {
        const code = mintGoogleCode(
          result === "signup" ? "5500000000" : "5512345678",
        );
        return `encorto://login?code=${code}`;
      }
      return `encorto://login?error=${result}`;
    },
    /** Demo y pruebas: cualquier ruta responde 503 `unavailable` con Retry-After. */
    setUnavailable(value: boolean) {
      unavailable = value;
    },
    /** Para pruebas: invalida todos los access tokens (como si vencieran). */
    expireAccessTokens() {
      access.clear();
    },
  };
}

export type MockServer = ReturnType<typeof createMockServer>;
