import { describe, expect, it } from "vitest";
import type { Charge } from "../api/types";
import {
  attendanceStep,
  type ChargeForm,
  canMove,
  chargeActions,
  chargeStep,
  MESSAGE_RULE,
  messageBlocked,
  messageStep,
  moveStep,
  mxIso,
  parseClock,
  remindOptions,
  remindStep,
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
    patient: {
      id: "665f1c2a9b3e4d0000000006",
      alias: "Luis Peña",
      phoneLast4: "0007",
    },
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

  it("agrega el anticipo de la cuenta al final de la línea", () => {
    expect(chargeStep(form, { depositMinor: 0, depositPercent: 30 })).toEqual({
      ok: true,
      step: "Cobrar Ana López | 650 | 2026-12-15T10:00:00-06:00 | Consulta | anticipo 30%",
    });
    const fixed = chargeStep(form, { depositMinor: 20_000, depositPercent: 0 });
    expect(fixed.ok && fixed.step).toMatch(/\| anticipo 200$/);
    const none = chargeStep(form, { depositMinor: 0, depositPercent: 0 });
    expect(none.ok && none.step).not.toMatch(/anticipo/);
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

describe("chargeActions", () => {
  it("pendiente y agendada: recordar, asistencia y reagendar", () => {
    expect(chargeActions(charge())).toEqual([
      "recordar",
      "asistencia",
      "reagendar",
      "mensaje",
    ]);
  });

  it("pagada: no se recuerda, sí se marca asistencia", () => {
    expect(chargeActions(charge({ status: "verified" }))).toEqual([
      "asistencia",
      "reagendar",
      "mensaje",
    ]);
  });

  it("vencida y sin asistir: volver a cobrar", () => {
    expect(
      chargeActions(charge({ status: "expired", attendance: "missed" })),
    ).toEqual(["cobrar", "mensaje"]);
  });

  it("cancelada: solo volver a cobrar y escribirle", () => {
    expect(
      chargeActions(charge({ status: "cancelled", attendance: "cancelled" })),
    ).toEqual(["cobrar", "mensaje"]);
  });

  it("no ofrece reagendar con el cobro incierto ni en borrador", () => {
    expect(chargeActions(charge({ status: "unknown" }))).not.toContain(
      "reagendar",
    );
    expect(chargeActions(charge({ status: "draft" }))).not.toContain(
      "reagendar",
    );
    expect(chargeActions(charge({ status: "sending" }))).not.toContain(
      "reagendar",
    );
  });

  it("sin paciente en el directorio no hay mensaje", () => {
    expect(
      chargeActions(
        charge({ patient: { id: null, alias: "X", phoneLast4: "0000" } }),
      ),
    ).not.toContain("mensaje");
  });
});

describe("canMove", () => {
  it("sigue agendada y con cobro movible", () => {
    for (const status of [
      "offered",
      "pending",
      "expired",
      "rejected",
      "verified",
    ] as const)
      expect(canMove(charge({ status }))).toBe(true);
    for (const status of ["draft", "sending", "unknown", "cancelled"] as const)
      expect(canMove(charge({ status }))).toBe(false);
    expect(canMove(charge({ attendance: "attended" }))).toBe(false);
    expect(canMove(charge({ attendance: "missed" }))).toBe(false);
  });
});

describe("moveStep", () => {
  const now = Date.parse("2026-12-14T12:00:00-06:00");
  const current = "2026-12-14T13:00:00-06:00";

  it("arma «Mover id | ISO con zona»", () => {
    const r = moveStep(
      { chargeId: "a1b2c3d4e5f60718", day: "2026-12-15", time: "930" },
      current,
      now,
    );
    expect(r).toEqual({
      ok: true,
      step: "Mover a1b2c3d4e5f60718 | 2026-12-15T09:30:00-06:00",
      at: "2026-12-15T09:30:00-06:00",
    });
  });

  it("rechaza pasado, la misma hora y datos sin llenar", () => {
    const f = { chargeId: "x", day: "2026-12-14", time: "11:00" };
    const past = moveStep(f, current, now);
    expect(past.ok).toBe(false);
    if (!past.ok) expect(past.errors.time).toMatch(/ya pasó/);
    const same = moveStep({ ...f, time: "13:00" }, current, now);
    expect(same.ok).toBe(false);
    if (!same.ok) expect(same.errors.time).toMatch(/ya está en esa fecha/);
    const empty = moveStep(
      { chargeId: "", day: "", time: "25:00" },
      current,
      now,
    );
    expect(empty.ok).toBe(false);
    if (!empty.ok) {
      expect(empty.errors.chargeId).toBeDefined();
      expect(empty.errors.day).toBeDefined();
      expect(empty.errors.time).toBeDefined();
    }
  });
});

describe("messageStep", () => {
  it("arma «Mensaje teléfono | texto» en una línea", () => {
    expect(
      messageStep({
        phone: "5500000000",
        text: "Hola, ¿te queda\nbien | a las 5?",
      }),
    ).toEqual({
      ok: true,
      step: "Mensaje 5500000000 | Hola, ¿te queda bien a las 5?",
    });
  });

  it("pide teléfono de 10 dígitos, texto y máximo 250", () => {
    const r = messageStep({ phone: "55", text: " " });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.phone).toBeDefined();
      expect(r.errors.text).toBe("Escribe el mensaje.");
    }
    const long = messageStep({ phone: "5500000000", text: "a".repeat(251) });
    expect(long.ok).toBe(false);
    if (!long.ok) expect(long.errors.text).toMatch(/Máximo 250/);
    expect(messageStep({ phone: "5500000000", text: "a".repeat(250) }).ok).toBe(
      true,
    );
  });

  it("explica la regla de las 24 horas y bloquea sin consentimiento", () => {
    expect(MESSAGE_RULE).toMatch(/24 horas/);
    expect(messageBlocked({ consent: false, phone: "5500000000" })).toMatch(
      /consentimiento/,
    );
    expect(messageBlocked({ consent: true, phone: "5500000000" })).toBeNull();
    expect(messageBlocked({ consent: true, phone: "55" })).toMatch(/teléfono/);
  });
});
