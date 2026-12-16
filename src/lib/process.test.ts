import { describe, expect, it } from "vitest";
import {
  groupNote,
  groupSteps,
  groupTone,
  STEP_ICON,
  stepCount,
  stepNote,
  stepTone,
} from "./process";

const step = (
  n: number,
  kind: "charge" | "chargeNew" | "remind" | "patient",
  state: "pending" | "done" | "failed" | "skipped" = "pending",
  result?: string,
) => ({ n, kind, state, result, summary: `paso ${n}` });

describe("el proceso del equipo", () => {
  it("un paso por aprobar espera; ya aprobado y en ejecución, está en curso", () => {
    expect(stepTone(step(1, "charge"))).toBe("wait");
    expect(stepTone(step(1, "charge"), "pending", true)).toBe("live");
    expect(stepNote(step(1, "charge"), "pending", true)).toBe("Haciéndolo…");
  });

  it("un cobro mandado sigue en curso hasta que el banco confirma", () => {
    const sent = step(1, "charge", "done");
    expect(stepTone(sent, "done")).toBe("live");
    expect(stepNote(sent, "done")).toBe("Mandado, esperando al banco");
  });

  it("un recordatorio hecho queda hecho, sin palabras de más", () => {
    const done = step(1, "remind", "done");
    expect(stepTone(done, "done")).toBe("ok");
    expect(stepNote(done, "done")).toBe("");
  });

  it("lo que no se aprobó no se hizo", () => {
    expect(stepTone(step(1, "charge"), "rejected")).toBe("off");
    expect(stepNote(step(1, "charge"), "rejected")).toBe("Rechazado");
    expect(stepNote(step(1, "charge"), "expired")).toBe("No se hizo");
    expect(stepTone(step(1, "charge", "failed"), "done")).toBe("bad");
  });

  it("junta los pasos seguidos del mismo tipo y los cuenta", () => {
    const groups = groupSteps([
      step(1, "patient"),
      step(2, "charge"),
      step(3, "chargeNew"),
      step(4, "charge"),
      step(5, "remind"),
    ]);
    expect(groups.map((g) => g.steps.length)).toEqual([1, 3, 1]);
    expect(groups.map((g) => g.agent)).toEqual([
      "quien",
      "en-corto",
      "recordatorio",
    ]);
    expect(stepCount("charge", 12)).toBe("12 cobros CoDi");
    expect(stepCount("remind", 1)).toBe("1 recordatorio");
    expect(stepCount("cancel", 1)).toBe("1 cobro por cancelar");
    expect(stepCount("cancel", 3)).toBe("3 cobros por cancelar");
  });

  it("el grupo toma el estado que más pide atención y resume cuántos van", () => {
    expect(groupTone(["ok", "live", "ok"])).toBe("live");
    expect(groupTone(["ok", "bad", "live"])).toBe("bad");
    expect(groupNote(["", ""])).toBe("");
    expect(
      groupNote(["Mandado, esperando al banco", "Mandado, esperando al banco"]),
    ).toBe("Mandado, esperando al banco");
    expect(groupNote(["Mandado, esperando al banco", "No se hizo", ""])).toBe(
      "1 mandado, esperando al banco · 1 no se hizo",
    );
  });
});

describe("paso cancel", () => {
  it("tiene ícono y, hecho, no pide más nota que «hecho»", () => {
    expect(STEP_ICON.cancel).toBe("cobros");
    expect(stepTone({ kind: "cancel", state: "done" })).toBe("ok");
    expect(stepNote({ kind: "cancel", state: "done" })).toBe("");
    expect(stepTone({ kind: "cancel", state: "failed" })).toBe("bad");
  });
});

describe("el estado real del cobro de un paso (chargeState, D37)", () => {
  type Status =
    | "waiting"
    | "paid"
    | "confirmed"
    | "attended"
    | "missed"
    | "cancelled"
    | "expired";
  const done = (status: Status, label: string) => ({
    ...step(1, "charge", "done", "📨 Le mandé a Ana su cita."),
    chargeState: { chargeId: "c1", status, label },
  });
  const cases: [Status, string, ReturnType<typeof stepTone>][] = [
    ["waiting", "Mandado, esperando al banco", "live"],
    ["paid", "Pagado, confirmado por el banco", "ok"],
    ["confirmed", "Confirmó su asistencia", "ok"],
    ["attended", "Asistió", "ok"],
    ["missed", "No asistió", "off"],
    ["cancelled", "Cancelado", "off"],
    ["expired", "Venció sin pago", "off"],
  ];

  it.each(cases)(
    "%s: usa la etiqueta del servidor y su tono",
    (status, label, tone) => {
      const st = done(status, label);
      expect(stepNote(st, "done")).toBe(label);
      expect(stepTone(st, "done")).toBe(tone);
    },
  );

  it("sin chargeState (servidor anterior): como antes, mandado y en curso", () => {
    const st = step(1, "chargeNew", "done");
    expect(stepNote(st, "done")).toBe("Mandado, esperando al banco");
    expect(stepTone(st, "done")).toBe("live");
  });

  it("un paso fallido sigue siendo «no se hizo» aunque traiga chargeState", () => {
    const st = {
      ...done("paid", "Pagado, confirmado por el banco"),
      state: "failed" as const,
    };
    expect(stepTone(st, "done")).toBe("bad");
  });
});
