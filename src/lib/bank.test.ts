import { describe, expect, it } from "vitest";
import { bankLine, bankView, retryErrorMessage } from "./bank";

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

describe("bankLine: la única frase del estado de la CLABE", () => {
  it("mientras se activa: una línea con chip y cuándo se activa", () => {
    for (const status of [
      "por-registrar",
      "registrando",
      "pendiente",
      "pendiente-manual",
    ] as const) {
      const l = bankLine({ status }, "•••• 7198");
      expect(l.text).toBe("CLABE •••• 7198 · Activándose");
      expect(l.note).toBe(
        "Banxico la activa en hasta 5 días hábiles. Mientras, tus cobros entran a la cuenta de En Corto.",
      );
    }
  });

  it("activa: sin segunda línea", () => {
    const l = bankLine({ status: "activa" }, "•••• 7198");
    expect(l.text).toBe("CLABE •••• 7198 · Activa");
    expect(l.note).toBeUndefined();
    expect(l.tone).toBe("ok");
  });

  it("rechazada: el texto de error de siempre y el reintento", () => {
    const l = bankLine(
      {
        status: "rechazada",
        message: "La CLABE no es válida para el banco.",
        canRetry: true,
      },
      "•••• 7198",
    );
    expect(l.error).toBe("La CLABE no es válida para el banco.");
    expect(l.canRetry).toBe(true);
    expect(l.note).toBeUndefined();
  });

  it("nunca dice «unos minutos»", () => {
    const l = bankLine({ status: "registrando" }, "•••• 7198");
    expect(`${l.text} ${l.note}`).not.toMatch(/minutos/);
  });
});
