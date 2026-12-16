import { describe, expect, it } from "vitest";
import { type AccountSignals, UNKNOWN_SIGNALS } from "./account-signals";
import { vocab } from "./business";
import {
  cardMode,
  DEFAULT_PREFS,
  type FirstStepId,
  firstSteps,
  newlyDone,
  parsePrefs,
  prefsKey,
  type StepState,
  sawIncomplete,
  shouldCelebrate,
  showInMenu,
} from "./first-steps";

const v = vocab("consultorio");
const none = { any: false, approved: false, unpaid: 0, answered: false };

/** Cuenta recién creada: CLABE en revisión, sin clientes ni cobros. */
const fresh: AccountSignals = {
  pending: 0,
  clients: { count: 0, firstName: null },
  charges: none,
  today: 0,
  calendar: false,
  bank: "pendiente",
  clientChannel: "window",
  canCharge: true,
};
const allDone: AccountSignals = {
  ...fresh,
  bank: "activa",
  clients: { count: 1, firstName: "Ana" },
  charges: { any: true, approved: true, unpaid: 0, answered: true },
};

const states = (sig: AccountSignals) =>
  Object.fromEntries(firstSteps(sig, v).steps.map((s) => [s.id, s.state]));

describe("primeros pasos: el modelo", () => {
  it("cinco pasos, el último opcional, con las palabras del giro", () => {
    const l = firstSteps(fresh, v);
    expect(l.steps.map((s) => s.id)).toEqual([
      "cuenta",
      "cliente",
      "cita",
      "whatsapp",
      "calendario",
    ]);
    expect(l.steps.map((s) => s.optional)).toEqual([
      false,
      false,
      false,
      false,
      true,
    ]);
    expect(l.steps[1]?.title).toBe("Agrega tu primer paciente");
    expect(firstSteps(fresh, vocab("clases")).steps[3]?.title).toBe(
      "Pídele a tu alumno que te escriba por WhatsApp",
    );
    expect(l.total).toBe(4);
  });

  it("cuenta nueva: la CLABE en revisión espera y lo que sigue es el cliente", () => {
    const l = firstSteps(fresh, v);
    expect(states(fresh)).toEqual({
      cuenta: "waiting",
      cliente: "todo",
      cita: "todo",
      whatsapp: "todo",
      calendario: "todo",
    });
    expect(l.steps[0]?.detail).toBe(
      "En revisión. Te avisamos cuando quede activa.",
    );
    expect(l.next?.id).toBe("cliente");
    expect(l.next?.action).toEqual({
      href: "/paciente/nuevo",
      params: { cobrar: "1" },
    });
    expect(l.done).toBe(0);
    expect(l.complete).toBe(false);
  });

  it("CLABE rechazada: es lo primero y abre su estado", () => {
    const l = firstSteps({ ...fresh, bank: "rechazada" }, v);
    expect(l.next?.id).toBe("cuenta");
    expect(l.next?.action.href).toBe("/conectores");
    expect(l.next?.agent).toBe("banco");
  });

  it("a la mitad: con cliente, lo que sigue deja la cita escrita con su nombre", () => {
    const sig = { ...fresh, bank: "activa" as const, clients: allDone.clients };
    const l = firstSteps(sig, v);
    expect(l.done).toBe(2);
    expect(l.next?.id).toBe("cita");
    expect(l.next?.action.draft).toBe(
      "Agenda a Ana mañana a las 10 y mándale su cobro",
    );
    expect(l.next?.say).toContain("Ana");
  });

  it("WhatsApp explica por qué en una línea y se calla al quedar hecho", () => {
    const sig = {
      ...allDone,
      charges: { any: true, approved: true, unpaid: 1, answered: false },
    };
    const l = firstSteps(sig, v);
    expect(l.next?.id).toBe("whatsapp");
    expect(l.next?.detail).toMatch(/24 horas/);
    expect(
      firstSteps(allDone, v).steps.find((s) => s.id === "whatsapp")?.detail,
    ).toBeNull();
  });

  it("todo lo obligatorio hecho: completa aunque falte el calendario", () => {
    const l = firstSteps(allDone, v);
    expect(l.complete).toBe(true);
    expect(l.next).toBeNull();
    expect(l.done).toBe(4);
    expect(states(allDone).calendario).toBe("todo");
  });

  it("solo falta lo que hace el banco: lo que sigue es el calendario", () => {
    const l = firstSteps({ ...allDone, bank: "registrando" }, v);
    expect(l.complete).toBe(false);
    expect(l.next?.id).toBe("calendario");
  });

  it("si ya conectó el calendario en la bienvenida, sale palomeado", () => {
    expect(states({ ...fresh, calendar: true }).calendario).toBe("done");
  });

  it("sin banco propio (operadora fija), la cuenta está lista", () => {
    expect(states({ ...fresh, bank: "none" }).cuenta).toBe("done");
  });

  it("cargando: nada palomeado ni resaltado, y no se muestra", () => {
    const l = firstSteps(UNKNOWN_SIGNALS, v);
    expect(l.steps.every((s) => s.state === "unknown")).toBe(true);
    expect(l.next).toBeNull();
    expect(l.anyKnown).toBe(false);
    expect(cardMode(l, DEFAULT_PREFS, false)).toBe("hidden");
    expect(showInMenu(l)).toBe(false);
  });

  it("un dato con error no cuenta como hecho ni como pendiente", () => {
    const l = firstSteps({ ...fresh, clients: null }, v);
    expect(l.steps[1]?.state).toBe("unknown");
    expect(l.next?.id).toBe("cita");
    expect(l.settled).toBe(false);
    expect(sawIncomplete(l)).toBe(false);
    expect(showInMenu(l)).toBe(false);
  });

  it("una cuenta lista a medio cargar no asoma la tarjeta (ni «Listo» después)", () => {
    const half = firstSteps({ ...allDone, charges: null }, v);
    expect(half.complete).toBe(false);
    expect(sawIncomplete(half)).toBe(false);
    expect(cardMode(half, DEFAULT_PREFS, false)).toBe("hidden");
    // Si ya se había visto sin terminar, un error al recargar no la esconde.
    expect(cardMode(half, DEFAULT_PREFS, false, true)).toBe("open");
  });
});

describe("primeros pasos: el paso de WhatsApp solo sin plantilla", () => {
  const ids = (sig: AccountSignals) =>
    firstSteps(sig, v).steps.map((s) => s.id);
  const replied = {
    ...allDone,
    charges: { any: true, approved: true, unpaid: 1, answered: false },
  };

  it("window: el paso existe, es obligatorio y dice que es temporal", () => {
    const l = firstSteps(replied, v);
    expect(ids(replied)).toContain("whatsapp");
    expect(l.total).toBe(4);
    expect(l.done).toBe(3);
    expect(l.complete).toBe(false);
    expect(l.next?.id).toBe("whatsapp");
    expect(l.next?.detail).toMatch(
      /^Solo mientras WhatsApp aprueba las plantillas/,
    );
    const ok = firstSteps(allDone, v);
    expect(ok.complete).toBe(true);
    expect(ok.done).toBe(4);
  });

  it("template: sin el paso, «N de 3», no es lo siguiente y completa sin él", () => {
    const sig = { ...replied, clientChannel: "template" as const };
    const l = firstSteps(sig, v);
    expect(ids(sig)).toEqual(["cuenta", "cliente", "cita", "calendario"]);
    expect(l.total).toBe(3);
    expect(l.done).toBe(3);
    expect(l.complete).toBe(true);
    expect(l.next).toBeNull();
    const fr = firstSteps({ ...fresh, clientChannel: "template" }, v);
    expect(fr.total).toBe(3);
    expect(fr.next?.id).toBe("cliente");
    expect(fr.steps.some((s) => s.id === "whatsapp")).toBe(false);
  });

  it("ausente o cargando: igual que template, sin el paso ni bloquear", () => {
    const sig = { ...replied, clientChannel: null };
    const l = firstSteps(sig, v);
    expect(ids(sig)).not.toContain("whatsapp");
    expect(l.total).toBe(3);
    expect(l.complete).toBe(true);
    expect(l.next).toBeNull();
    expect(firstSteps(UNKNOWN_SIGNALS, v).total).toBe(3);
  });
});

describe("primeros pasos: la tarjeta", () => {
  const open = firstSteps(fresh, v);
  const done = firstSteps(allDone, v);

  it("abierta, plegada o cerrada según lo guardado en el teléfono", () => {
    expect(cardMode(open, DEFAULT_PREFS, false)).toBe("open");
    expect(cardMode(open, { ...DEFAULT_PREFS, collapsed: true }, false)).toBe(
      "collapsed",
    );
    expect(cardMode(open, { ...DEFAULT_PREFS, dismissed: true }, false)).toBe(
      "hidden",
    );
  });

  it("completa se esconde; el menú la ofrece solo mientras falte algo", () => {
    expect(cardMode(done, DEFAULT_PREFS, false)).toBe("hidden");
    expect(showInMenu(open)).toBe(true);
    expect(showInMenu(done)).toBe(false);
  });

  it("«Listo, ya está todo» una sola vez y solo si se vio sin terminar", () => {
    expect(shouldCelebrate(done, DEFAULT_PREFS, true)).toBe(true);
    // En otro teléfono, una cuenta que ya estaba lista no lo ve.
    expect(shouldCelebrate(done, DEFAULT_PREFS, false)).toBe(false);
    expect(
      shouldCelebrate(done, { ...DEFAULT_PREFS, celebrated: true }, true),
    ).toBe(false);
    expect(
      shouldCelebrate(done, { ...DEFAULT_PREFS, dismissed: true }, true),
    ).toBe(false);
    expect(shouldCelebrate(open, DEFAULT_PREFS, true)).toBe(false);
    expect(cardMode(done, DEFAULT_PREFS, true)).toBe("celebrate");
  });

  it("la palomita recién ganada se anima una vez (no al cargar)", () => {
    const before = new Map<FirstStepId, StepState>(
      open.steps.map((s) => [s.id, s.state]),
    );
    expect(newlyDone(null, done.steps)).toEqual([]);
    expect(newlyDone(before, done.steps)).toEqual([
      "cuenta",
      "cliente",
      "cita",
      "whatsapp",
    ]);
    const after = new Map<FirstStepId, StepState>(
      done.steps.map((s) => [s.id, s.state]),
    );
    expect(newlyDone(after, done.steps)).toEqual([]);
  });

  it("lo guardado: por cuenta y tolerante a basura", () => {
    expect(parsePrefs(null)).toEqual(DEFAULT_PREFS);
    expect(parsePrefs("{no")).toEqual(DEFAULT_PREFS);
    expect(parsePrefs('{"dismissed":true,"collapsed":"si"}')).toEqual({
      ...DEFAULT_PREFS,
      dismissed: true,
    });
    expect(prefsKey("op/1")).toBe("en-corto.primeros-pasos.op_1");
  });
});
