import { describe, expect, it } from "vitest";
import {
  checkClabe,
  clabeCheckDigit,
  clabeError,
  normalizeClabe,
} from "./clabe";

describe("CLABE", () => {
  it("calcula el dígito de control con pesos 3-7-1", () => {
    // Ejemplo de Banxico: 032180000118359719 (BBVA/Ixe).
    expect(clabeCheckDigit("03218000011835971")).toBe(9);
    expect(clabeCheckDigit("00218070001234567")).toBe(0);
  });

  it("acepta una CLABE válida aunque traiga espacios o guiones", () => {
    expect(checkClabe("032 180 00011835971-9")).toEqual({
      ok: true,
      clabe: "032180000118359719",
    });
    expect(normalizeClabe(" 0021-8070 ")).toBe("00218070");
  });

  it("rechaza el formato y el dígito de control incorrectos", () => {
    expect(checkClabe("12345")).toEqual({ ok: false, reason: "formato" });
    expect(checkClabe("03218000011835971a")).toEqual({
      ok: false,
      reason: "formato",
    });
    expect(checkClabe("032180000118359718")).toEqual({
      ok: false,
      reason: "control",
    });
  });

  it("da mensajes en palabras de la operadora", () => {
    expect(clabeError("032180000118359719")).toBeNull();
    expect(clabeError("123")).toMatch(/18 dígitos/);
    expect(clabeError("032180000118359710")).toMatch(/último dígito/);
  });
});
