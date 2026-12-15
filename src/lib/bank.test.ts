import { describe, expect, it } from "vitest";
import { bankView, retryErrorMessage } from "./bank";

describe("bankView", () => {
  it("muestra la frase del backend tal cual", () => {
    const v = bankView({
      status: "rechazada",
      reason: "INVALID_CLABE",
      message: "La CLABE no es válida para el banco.",
      canRetry: true,
    });
    expect(v.message).toBe("La CLABE no es válida para el banco.");
    expect(v.tone).toBe("bad");
    expect(v.canRetry).toBe(true);
    expect(v.suggestFix).toBe(true);
    expect(v.working).toBe(false);
  });

  it("sin frase usa una propia por estado", () => {
    expect(bankView({ status: "activa" }).message).toMatch(/llegan/);
    expect(bankView({ status: "activa" }).tone).toBe("ok");
  });

  it("solo reintenta una rechazada y solo si el backend lo permite", () => {
    expect(bankView({ status: "rechazada" }).canRetry).toBe(false);
    expect(bankView({ status: "activa", canRetry: true }).canRetry).toBe(false);
    expect(
      bankView({ status: "pendiente-manual", canRetry: false }).canRetry,
    ).toBe(false);
  });

  it("en fila o en curso se actualiza solo", () => {
    for (const status of ["por-registrar", "registrando", "pendiente"] as const)
      expect(bankView({ status }).working).toBe(true);
    expect(bankView({ status: "pendiente-manual" }).working).toBe(false);
  });

  it("el 409 del reintento se explica", () => {
    expect(retryErrorMessage(409, "x")).toMatch(/ya no se puede reintentar/);
    expect(retryErrorMessage(500, "x")).toBe("x");
  });
});
