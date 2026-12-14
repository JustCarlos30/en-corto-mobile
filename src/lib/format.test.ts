import { describe, expect, it } from "vitest";
import {
  formatMoney,
  formatTime,
  mxDay,
  normalizePhone,
  parsePesos,
  statusInfo,
} from "./format";

describe("formato", () => {
  it("dinero en centavos", () => {
    expect(formatMoney(605_000)).toBe("$6,050");
    expect(formatMoney(55_050)).toBe("$550.50");
    expect(formatMoney(0)).toBe("$0");
    expect(formatMoney(123_456_789)).toBe("$1,234,567.89");
  });

  it("pesos escritos → centavos", () => {
    expect(parsePesos("550")).toBe(55_000);
    expect(parsePesos("$1,200.5")).toBe(120_050);
    expect(parsePesos("12.345")).toBeNull();
    expect(parsePesos("abc")).toBeNull();
  });

  it("día y hora de México (UTC-6)", () => {
    expect(mxDay(new Date("2026-12-15T03:00:00Z"))).toBe("2026-12-14");
    expect(mxDay(new Date("2026-12-15T03:00:00Z"), 1)).toBe("2026-12-15");
    expect(formatTime("2026-12-14T19:00:00Z")).toBe("13:00");
  });

  it("teléfonos con +52", () => {
    expect(normalizePhone("+52 55 1234 5678")).toBe("5512345678");
    expect(normalizePhone("521 5512345678")).toBe("5512345678");
    expect(normalizePhone("1234")).toBeNull();
  });

  it("solo verified se muestra como ¡Ya cayó!", () => {
    expect(statusInfo("verified").label).toBe("¡Ya cayó!");
    for (const s of ["pending", "unknown", "offered", "sending"] as const) {
      expect(statusInfo(s).label).not.toMatch(/cayó/);
    }
  });
});
