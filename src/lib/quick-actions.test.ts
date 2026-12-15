import { describe, expect, it } from "vitest";
import type { Charge } from "../api/types";
import {
  attendanceStep,
  type ChargeForm,
  chargeActions,
  chargeStep,
  mxIso,
  parseClock,
  remindOptions,
  remindStep,
  rescheduleDraft,
} from "./quick-actions";

const form: ChargeForm = {
  alias: "Ana López",
  amount: "650",
  day: "2026-12-15",
  time: "10:00",
  concept: "Consulta",
};

function charge(over: Partial<Charge> = {}): Charge {
  return {
    id: "c1",
    patient: { id: null, alias: "Luis Hernández", phoneLast4: "0106" },
    amountMinor: 55_000,
    concept: "Consulta",
    appointmentAt: "2026-12-14T19:00:00.000Z",
    status: "pending",
    attendance: "scheduled",
    createdAt: "2026-12-14T12:00:00.000Z",
    ...over,
  };
}

describe("chargeStep", () => {
  it("arma el paso del ejemplo del contrato", () => {
    expect(chargeStep(form)).toEqual({
      ok: true,
      step: "Cobrar Ana López | 650 | 2026-12-15T10:00:00-06:00 | Consulta",
    });
  });

  it("acepta centavos, hora corta y concepto vacío", () => {
    const r = chargeStep({
      ...form,
      amount: "$650.5",
      time: "930",
      concept: "",
    });
    expect(r).toEqual({
      ok: true,
      step: "Cobrar Ana López | 650.50 | 2026-12-15T09:30:00-06:00 | Consulta",
    });
  });

  it("quita los separadores del texto libre", () => {
    const r = chargeStep({ ...form, alias: "Ana | López; x", concept: "A|B" });
    expect(r.ok && r.step).toBe(
      "Cobrar Ana López x | 650 | 2026-12-15T10:00:00-06:00 | A B",
    );
  });

  it("explica qué campos faltan", () => {
    const r = chargeStep({ ...form, alias: " ", amount: "0", time: "25:00" });
    expect(r.ok).toBe(false);
    if (!r.ok)
      expect(Object.keys(r.errors).sort()).toEqual(["alias", "amount", "time"]);
  });

  it("rechaza un concepto de más de 40 letras", () => {
    const r = chargeStep({ ...form, concept: "x".repeat(41) });
    expect(r.ok).toBe(false);
  });
});

describe("parseClock", () => {
  it("normaliza horas", () => {
    expect(parseClock("9")).toBe("09:00");
    expect(parseClock("9:5")).toBeNull();
    expect(parseClock("09.30")).toBe("09:30");
    expect(parseClock("1830")).toBe("18:30");
    expect(parseClock("24:00")).toBeNull();
    expect(parseClock("abc")).toBeNull();
  });
});

describe("mxIso", () => {
  it("escribe la hora de México con su zona", () => {
    expect(mxIso(Date.parse("2026-12-14T16:00:00Z"))).toBe(
      "2026-12-14T10:00:00-06:00",
    );
    expect(mxIso(Date.parse("2026-12-15T03:00:00Z"))).toBe(
      "2026-12-14T21:00:00-06:00",
    );
  });
});

describe("remindOptions", () => {
  it("todas las opciones quedan en el futuro", () => {
    const now = Date.parse("2026-12-14T16:00:00Z"); // 10:00 en México
    const opts = remindOptions(now);
    expect(opts.map((o) => o.id)).toEqual(["1h", "tarde", "manana"]);
    for (const o of opts) expect(Date.parse(o.at)).toBeGreaterThan(now);
    expect(opts[1]?.at).toBe("2026-12-14T18:00:00-06:00");
    expect(opts[2]?.at).toBe("2026-12-15T09:00:00-06:00");
  });

  it("sin «hoy 6 pm» si ya es tarde", () => {
    const now = Date.parse("2026-12-15T00:30:00Z"); // 18:30 en México
    expect(remindOptions(now).map((o) => o.id)).toEqual(["1h", "manana"]);
  });
});

describe("pasos de recordatorio y asistencia", () => {
  it("usa el formato del asistente", () => {
    expect(remindStep("abc123", "2026-12-14T18:00:00-06:00")).toBe(
      "Recordar abc123 | 2026-12-14T18:00:00-06:00",
    );
    expect(attendanceStep("abc123", "attended")).toBe(
      "Asistencia abc123 | asistio",
    );
    expect(attendanceStep("abc123", "missed")).toBe(
      "Asistencia abc123 | falto",
    );
    expect(attendanceStep("abc123", "cancelled")).toBe(
      "Asistencia abc123 | cancelada",
    );
  });
});

describe("rescheduleDraft", () => {
  it("deja el mensaje listo para completar", () => {
    expect(rescheduleDraft(charge())).toBe(
      "Reagenda la cita de Luis Hernández (14 dic 13:00) para ",
    );
  });
});

describe("chargeActions", () => {
  it("pendiente y agendada: recordar, asistencia y reagendar", () => {
    expect(chargeActions(charge())).toEqual([
      "recordar",
      "asistencia",
      "reagendar",
    ]);
  });

  it("pagada: no se recuerda, sí se marca asistencia", () => {
    expect(chargeActions(charge({ status: "verified" }))).toEqual([
      "asistencia",
      "reagendar",
    ]);
  });

  it("vencida y sin asistir: volver a cobrar", () => {
    expect(
      chargeActions(charge({ status: "expired", attendance: "missed" })),
    ).toEqual(["cobrar"]);
  });

  it("cancelada: solo volver a cobrar", () => {
    expect(
      chargeActions(charge({ status: "cancelled", attendance: "cancelled" })),
    ).toEqual(["cobrar"]);
  });
});
