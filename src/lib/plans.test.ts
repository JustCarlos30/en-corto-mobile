import { describe, expect, it } from "vitest";
import type { Plan } from "../api/types";
import {
  approvalBody,
  formatCountdown,
  isActionable,
  remainingMs,
  selectableSteps,
  toggleStep,
} from "./plans";

const NOW = Date.parse("2026-12-14T18:00:00Z");

function plan(
  states: Plan["steps"][number]["state"][],
  over: Partial<Plan> = {},
): Plan {
  return {
    id: "p1",
    status: "pending",
    source: "assistant",
    createdAt: new Date(NOW - 60_000).toISOString(),
    expiresAt: new Date(NOW + 5 * 60_000).toISOString(),
    steps: states.map((state, i) => ({
      n: i + 1,
      kind: "remind",
      summary: `Paso ${i + 1}`,
      state,
    })),
    ...over,
  };
}

describe("selección de pasos", () => {
  it("solo los pasos pendientes se pueden elegir", () => {
    expect(
      selectableSteps(plan(["pending", "done", "pending", "failed"])),
    ).toEqual([1, 3]);
  });

  it("toggle agrega y quita sin mutar", () => {
    const a = new Set<number>([1]);
    const b = toggleStep(a, 2);
    expect([...b]).toEqual([1, 2]);
    expect([...a]).toEqual([1]);
    expect([...toggleStep(b, 1)]).toEqual([2]);
  });

  it("sin selección no hay nada que aprobar", () => {
    expect(approvalBody(plan(["pending", "pending"]), new Set())).toBeNull();
  });

  it("todos los pendientes elegidos → aprobar todo (sin steps)", () => {
    expect(approvalBody(plan(["pending", "pending"]), new Set([2, 1]))).toEqual(
      {},
    );
    // Un paso ya hecho no cuenta para «todos».
    expect(approvalBody(plan(["done", "pending"]), new Set([2]))).toEqual({});
  });

  it("algunos → solo esos números, ordenados", () => {
    expect(
      approvalBody(plan(["pending", "pending", "pending"]), new Set([3, 1])),
    ).toEqual({
      steps: [1, 3],
    });
  });

  it("ignora números que no se pueden aprobar", () => {
    expect(
      approvalBody(plan(["pending", "done", "pending"]), new Set([2, 3])),
    ).toEqual({
      steps: [3],
    });
    expect(approvalBody(plan(["pending", "done"]), new Set([2]))).toBeNull();
  });
});

describe("vigencia", () => {
  it("cuenta hacia atrás y deja de ser accionable al vencer", () => {
    const p = plan(["pending"]);
    expect(remainingMs(p, NOW)).toBe(300_000);
    expect(isActionable(p, NOW)).toBe(true);
    expect(isActionable(p, NOW + 300_000)).toBe(false);
    expect(isActionable(plan(["pending"], { status: "done" }), NOW)).toBe(
      false,
    );
    expect(isActionable(plan(["done"]), NOW)).toBe(false);
  });

  it("formatea el tiempo restante", () => {
    expect(formatCountdown(299_000)).toBe("4:59");
    expect(formatCountdown(59_500)).toBe("1:00");
    expect(formatCountdown(3_720_000)).toBe("1 h 02 min");
    expect(formatCountdown(0)).toBe("0:00");
  });
});
