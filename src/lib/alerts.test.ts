import { describe, expect, it } from "vitest";
import type { Charge, Plan } from "../api/types";
import {
  addAlert,
  alertText,
  MAX_ALERTS,
  markAllSeen,
  needsAction,
  pendingFromRest,
  UNCONFIRMED_DRAFTS,
  unansweredActions,
  unreadCount,
} from "./alerts";
import { charge } from "./fixtures.test-util";

const T = "2026-12-14T16:00:00.000Z";
const raw = (over: Record<string, unknown> = {}) => ({
  id: "1",
  at: T,
  chargeId: "c1",
  kind: "payment_sent",
  ...over,
});

describe("addAlert", () => {
  it("suma el más reciente primero y sin leer", () => {
    let feed = addAlert([], raw());
    feed = addAlert(feed, raw({ id: "2", kind: "patient_message" }));
    expect(feed.map((a) => a.id)).toEqual(["2", "1"]);
    expect(unreadCount(feed)).toBe(2);
  });

  it("ignora los sin tipo, sin cobro o ya vistos por id; un tipo nuevo se guarda", () => {
    expect(addAlert([], raw({ kind: undefined }))).toEqual([]);
    expect(addAlert([], raw({ kind: "algo_nuevo" }))[0]?.kind).toBe(
      "algo_nuevo",
    );
    expect(addAlert([], raw({ chargeId: undefined }))).toEqual([]);
    const feed = addAlert([], raw());
    expect(addAlert(feed, raw())).toBe(feed);
  });

  it("no repite el mismo aviso que llega por SSE y por push", () => {
    const feed = addAlert([], raw());
    const again = addAlert(
      feed,
      raw({ id: "push-x", at: "2026-12-14T16:00:30.000Z" }),
    );
    expect(again).toHaveLength(1);
  });

  it("completa el plan si el segundo aviso lo trae", () => {
    const feed = addAlert([], raw({ kind: "move_requested" }));
    const again = addAlert(
      feed,
      raw({ id: "push-x", kind: "move_requested", planId: "p9" }),
    );
    expect(again[0]?.planId).toBe("p9");
  });

  it("el mismo tipo mucho después sí es otro aviso", () => {
    const feed = addAlert([], raw());
    const later = addAlert(
      feed,
      raw({ id: "2", at: "2026-12-14T17:00:00.000Z" }),
    );
    expect(later).toHaveLength(2);
  });

  it("guarda solo los últimos", () => {
    let feed: ReturnType<typeof addAlert> = [];
    for (let i = 0; i < MAX_ALERTS + 5; i++)
      feed = addAlert(feed, raw({ id: String(i), chargeId: `c${i}`, at: T }));
    expect(feed).toHaveLength(MAX_ALERTS);
    expect(feed[0]?.id).toBe(String(MAX_ALERTS + 4));
  });
});

describe("estado de lectura", () => {
  it("marca todo como visto y conserva la lista si ya estaba", () => {
    const feed = addAlert([], raw());
    const seen = markAllSeen(feed);
    expect(unreadCount(seen)).toBe(0);
    expect(markAllSeen(seen)).toBe(seen);
  });
});

describe("textos", () => {
  it("cada tipo tiene título y qué sigue, y los que piden acción se distinguen", () => {
    expect(alertText("move_requested").title).toBe("Quiere cambiar su cita");
    expect(alertText("payment_unknown").title).toBe("Confirmando con el banco");
    expect(alertText("payment_unknown").hint).toMatch(/no lo repitas/);
    expect(alertText("payment_unknown").tone).toBe("wait");
    expect(needsAction("move_requested")).toBe(true);
    expect(needsAction("attendance_confirmed")).toBe(false);
    expect(needsAction("payment_sent")).toBe(false);
  });
});

describe("pendingFromRest", () => {
  const plan = (over: Partial<Plan>): Plan => ({
    id: "p",
    status: "pending",
    source: "patient",
    createdAt: T,
    expiresAt: "2026-12-14T17:00:00.000Z",
    steps: [],
    ...over,
  });
  const charge = (over: Partial<Charge>): Charge => ({
    id: "c",
    patient: { id: null, alias: "A", phoneLast4: "0000" },
    amountMinor: 100,
    concept: "x",
    appointmentAt: T,
    status: "pending",
    attendance: "scheduled",
    createdAt: T,
    ...over,
  });
  const now = Date.parse(T);

  it("toma pedidos de pacientes vigentes y cobros en unknown", () => {
    const r = pendingFromRest(
      [
        plan({ id: "a" }),
        plan({ id: "b", source: "app" }),
        plan({ id: "c", status: "done" }),
        plan({ id: "d", expiresAt: "2026-12-14T15:00:00.000Z" }),
      ],
      [
        charge({ id: "u", status: "unknown" }),
        charge({ id: "v", status: "verified" }),
        charge({ id: "w", status: "unknown", attendance: "missed" }),
      ],
      now,
    );
    expect(r.moveRequests.map((p) => p.id)).toEqual(["a"]);
    expect(r.unknownCharges.map((c) => c.id)).toEqual(["u"]);
  });
});

describe("patient_unreachable", () => {
  it("dice a quién no pudo escribirle y qué hacer", () => {
    const t = alertText("patient_unreachable", "Ana");
    expect(t.title).toBe("No pude escribirle a Ana");
    expect(t.hint).toBe(
      "El mensaje no le llegó. Revisa su WhatsApp y, si hace falta, escríbele tú.",
    );
    expect(alertText("patient_unreachable").title).toBe("No pude escribirle");
  });
  it("pide atención y se suma a la lista; un tipo desconocido se guarda", () => {
    expect(needsAction("patient_unreachable")).toBe(true);
    const raw = { id: "e1", at: "2026-01-01T10:00:00Z", chargeId: "c1" };
    expect(addAlert([], { ...raw, kind: "patient_unreachable" })).toHaveLength(
      1,
    );
    expect(addAlert([], { ...raw, kind: "algo_nuevo" })).toHaveLength(1);
  });
});

describe("payment_unanswered", () => {
  it("dice «Cobro sin pagar» con las palabras del giro", () => {
    const t = alertText("payment_unanswered");
    expect(t.title).toBe("Cobro sin pagar");
    expect(t.hint).toBe(
      "El cobro CoDi de un cliente venció sin pagarse. Decide si recordarle, cancelarlo o dejarlo así.",
    );
    expect(alertText("payment_unanswered", "Ana", "paciente").hint).toBe(
      "El cobro CoDi de un paciente venció sin pagarse. Decide si recordarle, cancelarlo o dejarlo así.",
    );
    expect(needsAction("payment_unanswered")).toBe(true);
  });

  it("se suma a la lista y abre el cobro", () => {
    const feed = addAlert([], raw({ kind: "payment_unanswered" }));
    expect(feed[0]).toMatchObject({
      kind: "payment_unanswered",
      chargeId: "c1",
    });
  });

  it("ofrece recordar (borrador) y cancelar solo si sigue sin pagar", () => {
    const open = charge("c1", {
      status: "expired",
      patient: { id: "p1", alias: "Ana", phoneLast4: "0001" },
    });
    expect(unansweredActions(open)).toEqual({
      remindDraft: "Recuérdale a Ana su pago",
      cancel: true,
    });
    expect(unansweredActions({ ...open, status: "verified" })).toEqual({
      remindDraft: null,
      cancel: false,
    });
    expect(unansweredActions(undefined).cancel).toBe(false);
  });
});

describe("un tipo de aviso que la app no conoce", () => {
  it("se pinta neutral y no pide atención", () => {
    const t = alertText("algo_del_futuro", "Ana");
    expect(t.title).toBe("Aviso nuevo");
    expect(t.hint.length).toBeGreaterThan(10);
    expect(t.tone).toBe("off");
    expect(needsAction("algo_del_futuro")).toBe(false);
  });
});

describe("appointment_unconfirmed", () => {
  const at = "2026-12-14T23:00:00.000Z"; // 17:00 en México

  it("dice «Cita sin confirmar» con el alias y la hora de la cita", () => {
    const t = alertText("appointment_unconfirmed", "Ana Pérez", "paciente", at);
    expect(t.title).toBe("Cita sin confirmar");
    expect(t.hint).toBe("Ana Pérez no ha confirmado su cita de las 17:00.");
    expect(t.tone).toBe("wait");
  });

  it("sin alias o sin hora usa palabras neutras", () => {
    expect(
      alertText("appointment_unconfirmed", undefined, "cliente", at).hint,
    ).toBe("Tu cliente no ha confirmado su cita de las 17:00.");
    expect(alertText("appointment_unconfirmed", "Ana").hint).toBe(
      "Ana no ha confirmado su cita.",
    );
    expect(
      alertText("appointment_unconfirmed", "Ana", "cliente", "x").hint,
    ).toBe("Ana no ha confirmado su cita.");
  });

  it("pide que ella haga algo, guarda alias y hora y abre el cobro", () => {
    expect(needsAction("appointment_unconfirmed")).toBe(true);
    const item = addAlert(
      [],
      raw({
        kind: "appointment_unconfirmed",
        alias: " Ana ",
        appointmentAt: at,
      }),
    )[0];
    expect(item).toMatchObject({
      kind: "appointment_unconfirmed",
      chargeId: "c1",
      alias: "Ana",
      appointmentAt: at,
    });
    expect(item?.planId).toBeUndefined();
  });

  it("alias y hora son opcionales", () => {
    const item = addAlert([], raw({ kind: "appointment_unconfirmed" }))[0];
    expect(item && "alias" in item).toBe(false);
    expect(item && "appointmentAt" in item).toBe(false);
  });

  it("las frases del borrador son las que el servidor entiende, tal cual", () => {
    expect(UNCONFIRMED_DRAFTS).toEqual({
      remind: "recuérdale",
      release: "libera el espacio",
      keep: "déjala así",
    });
  });
});
