import { describe, expect, it } from "vitest";
import type { Charge } from "../types";
import {
  ISO_WITH_OFFSET,
  MESSAGES_PER_PLAN,
  messageProblem,
  moveProblem,
  WINDOW_MS,
  windowOpen,
} from "./rules";

const NOW = Date.parse("2026-12-14T18:00:00Z");
const FUTURE = NOW + 86_400_000;
const charge = (over: Partial<Charge> = {}): Charge => ({
  id: "a1b2c3d4e5f60718",
  patient: { id: null, alias: "Ana", phoneLast4: "0001" },
  amountMinor: 100,
  concept: "x",
  appointmentAt: new Date(NOW + 3_600_000).toISOString(),
  status: "pending",
  attendance: "scheduled",
  createdAt: "2026-12-14T10:00:00Z",
  ...over,
});

describe("moveProblem: los motivos del servidor", () => {
  it.each([
    [{ status: "cancelled" }, /^esa cita está cancelada\.$/],
    [{ attendance: "cancelled" }, /^esa cita está cancelada\.$/],
    [{ attendance: "attended" }, /ya se cerró/],
    [{ attendance: "missed" }, /ya se cerró/],
    [{ status: "draft" }, /borrador sin aprobar/],
    [{ status: "sending" }, /se está enviando a pey/],
    [{ status: "unknown" }, /no se sabe si el cobro CoDi/],
  ] as const)("%o", (over, re) => {
    expect(moveProblem(charge(over), FUTURE, NOW)).toMatch(re);
  });

  it("fecha pasada, cita ajena y misma fecha", () => {
    expect(moveProblem(charge(), NOW - 1, NOW)).toBe(
      "la nueva fecha de la cita ya pasó.",
    );
    expect(moveProblem(undefined, FUTURE, NOW)).toBe(
      "esa cita no existe o no es tuya.",
    );
    expect(moveProblem(charge(), Date.parse(charge().appointmentAt), NOW)).toBe(
      "esa cita ya está en esa fecha y hora.",
    );
  });

  it("deja mover pagadas, ofrecidas, vencidas y rechazadas", () => {
    for (const status of [
      "verified",
      "offered",
      "pending",
      "expired",
      "rejected",
    ] as const)
      expect(moveProblem(charge({ status }), FUTURE, NOW)).toBeNull();
  });

  it("la fecha debe traer zona", () => {
    expect(ISO_WITH_OFFSET.test("2026-12-17T12:00:00-06:00")).toBe(true);
    expect(ISO_WITH_OFFSET.test("2026-12-17T12:00:00Z")).toBe(true);
    expect(ISO_WITH_OFFSET.test("2026-12-17T12:00")).toBe(false);
    expect(ISO_WITH_OFFSET.test("mañana")).toBe(false);
  });
});

describe("messageProblem", () => {
  const ana = {
    alias: "Ana López",
    consent: true,
    lastInboundAt: NOW - 3600_000,
  };

  it("se puede dentro de la ventana de 24 h", () => {
    expect(messageProblem(ana, NOW)).toBeNull();
    expect(windowOpen(NOW - WINDOW_MS, NOW)).toBe(true);
    expect(windowOpen(NOW - WINDOW_MS - 1, NOW)).toBe(false);
  });

  it("ventana cerrada, sin consentimiento, sin paciente, apagado", () => {
    expect(
      messageProblem({ ...ana, lastInboundAt: NOW - 2 * WINDOW_MS }, NOW),
    ).toMatch(/^la ventana de 24 h de WhatsApp con \*Ana López\* está cerrada/);
    expect(messageProblem({ ...ana, lastInboundAt: undefined }, NOW)).toMatch(
      /ventana de 24 h/,
    );
    expect(messageProblem({ ...ana, consent: false }, NOW)).toMatch(
      /consentimiento/,
    );
    expect(messageProblem(undefined, NOW)).toMatch(/no encuentro/);
    expect(messageProblem(ana, NOW, false)).toBe(
      "los mensajes a pacientes no están activados en este consultorio.",
    );
  });

  it("hasta 3 por plan", () => {
    expect(MESSAGES_PER_PLAN).toBe(3);
  });
});
