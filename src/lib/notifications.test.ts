import { describe, expect, it } from "vitest";
import {
  PREF_FOR_PUSH,
  PUSH_PREFS,
  parsePushData,
  pushEnabled,
  routeForPush,
  withPrefDefaults,
} from "./notifications";

describe("PushData", () => {
  it("lee los tres tipos del contrato con su id", () => {
    expect(
      parsePushData({ type: "payment.verified", chargeId: "c-1" }),
    ).toEqual({ type: "payment.verified", chargeId: "c-1" });
    expect(parsePushData({ type: "plan.created", planId: "p1" })).toEqual({
      type: "plan.created",
      planId: "p1",
    });
    expect(parsePushData({ type: "chat.message", messageId: "m9" })).toEqual({
      type: "chat.message",
      messageId: "m9",
    });
    expect(parsePushData({ type: "chat.message" })).toEqual({
      type: "chat.message",
    });
  });

  it("un patient.alert appointment_unconfirmed abre su cobro", () => {
    expect(
      parsePushData({
        type: "patient.alert",
        chargeId: "c-9",
        kind: "appointment_unconfirmed",
      }),
    ).toEqual({
      type: "patient.alert",
      chargeId: "c-9",
      kind: "appointment_unconfirmed",
    });
  });

  it("ignora tipos desconocidos, datos sin su id y ids raros", () => {
    expect(parsePushData(undefined)).toBeNull();
    expect(parsePushData({ chargeId: "c-1" })).toBeNull();
    expect(parsePushData({ type: "charge.updated", chargeId: "c" })).toBeNull();
    expect(parsePushData({ type: "payment.verified" })).toBeNull();
    expect(parsePushData({ type: "plan.created", planId: 3 })).toBeNull();
    expect(
      parsePushData({ type: "payment.verified", chargeId: "../../x" }),
    ).toBeNull();
  });

  it("no deja pasar campos de otros tipos", () => {
    expect(
      parsePushData({
        type: "payment.verified",
        chargeId: "c-1",
        planId: "p",
        phone: "5512345678",
      }),
    ).toEqual({ type: "payment.verified", chargeId: "c-1" });
  });
});

describe("ruta de cada aviso", () => {
  it("payment.verified abre el cobro", () => {
    const d = { type: "payment.verified", chargeId: "c 1" } as const;
    expect(routeForPush(d)).toEqual({
      pathname: "/cobro/[id]",
      params: { id: "c 1" },
    });
  });

  it("plan.created abre la aprobación con ese plan", () => {
    const d = { type: "plan.created", planId: "plan-7" } as const;
    expect(routeForPush(d)).toEqual({
      pathname: "/planes",
      params: { plan: "plan-7" },
    });
  });

  it("chat.message abre el chat", () => {
    expect(
      routeForPush({ type: "chat.message", messageId: "m3" }).pathname,
    ).toBe("/chat");
    expect(routeForPush({ type: "chat.message" }).pathname).toBe("/chat");
  });
});

describe("preferencias", () => {
  it("cada tipo tiene su preferencia", () => {
    expect(PREF_FOR_PUSH).toEqual({
      "payment.verified": "paymentVerified",
      "plan.created": "planCreated",
      "chat.message": "chatMessage",
      "patient.alert": "patientAlert",
    });
    expect(PUSH_PREFS.map((p) => [p.type, p.key])).toEqual(
      Object.entries(PREF_FOR_PUSH),
    );
  });

  it("chargeUpdated está reservada: no se muestra", () => {
    expect(PUSH_PREFS.some((p) => (p.key as string) === "chargeUpdated")).toBe(
      false,
    );
  });

  it("usa las omisiones del contrato", () => {
    expect(withPrefDefaults(undefined)).toEqual({
      paymentVerified: true,
      planCreated: true,
      chatMessage: true,
      chargeUpdated: false,
      patientAlert: true,
    });
    expect(withPrefDefaults({ planCreated: false }).planCreated).toBe(false);
  });

  it("apagar una preferencia apaga solo su tipo", () => {
    const prefs = { chatMessage: false };
    expect(pushEnabled("chat.message", prefs)).toBe(false);
    expect(pushEnabled("payment.verified", prefs)).toBe(true);
    expect(pushEnabled("plan.created", prefs)).toBe(true);
    expect(pushEnabled("plan.created", undefined)).toBe(true);
  });
});

describe("patient.alert", () => {
  it("lee chargeId, kind y planId; un kind nuevo se conserva y uno ilegible se descarta sin tirar el aviso", () => {
    expect(
      parsePushData({
        type: "patient.alert",
        chargeId: "c1",
        kind: "move_requested",
        planId: "p1",
        phone: "5512345678",
      }),
    ).toEqual({
      type: "patient.alert",
      chargeId: "c1",
      planId: "p1",
      kind: "move_requested",
    });
    expect(
      parsePushData({ type: "patient.alert", chargeId: "c1", kind: "nuevo" }),
    ).toEqual({ type: "patient.alert", chargeId: "c1", kind: "nuevo" });
    expect(
      parsePushData({ type: "patient.alert", chargeId: "c1", kind: "<b>" }),
    ).toEqual({ type: "patient.alert", chargeId: "c1" });
    expect(
      parsePushData({ type: "patient.alert", kind: "payment_sent" }),
    ).toBeNull();
  });

  it("abre el plan si lo hay, si no el cobro", () => {
    expect(
      routeForPush({ type: "patient.alert", chargeId: "c1", planId: "p1" }),
    ).toEqual({ pathname: "/planes", params: { plan: "p1" } });
    expect(
      routeForPush({
        type: "patient.alert",
        chargeId: "c1",
        kind: "payment_sent",
      }),
    ).toEqual({ pathname: "/cobro/[id]", params: { id: "c1" } });
  });

  it("su preferencia es patientAlert, activa por omisión, y se puede cambiar", () => {
    expect(PREF_FOR_PUSH["patient.alert"]).toBe("patientAlert");
    expect(pushEnabled("patient.alert", undefined)).toBe(true);
    expect(pushEnabled("patient.alert", { patientAlert: false })).toBe(false);
    expect(PUSH_PREFS.some((p) => p.key === "patientAlert")).toBe(true);
  });
});
