import { describe, expect, it } from "vitest";
import {
  UNCONFIRMED_OPTIONS,
  unconfirmedHelp,
  unconfirmedHours,
} from "./unconfirmed";

describe("aviso de citas sin confirmar", () => {
  it("ofrece apagado y 1, 2 o 3 horas antes", () => {
    expect(UNCONFIRMED_OPTIONS.map((o) => o.label)).toEqual([
      "Apagado",
      "1 hora antes",
      "2 horas antes",
      "3 horas antes",
    ]);
  });

  it("un servidor anterior (sin el campo) o un valor raro cuenta como apagado", () => {
    expect(unconfirmedHours(undefined)).toBe(0);
    expect(unconfirmedHours({} as never)).toBe(0);
    expect(unconfirmedHours({ unconfirmedAlertHours: 7 as never })).toBe(0);
    for (const h of [0, 1, 2, 3] as const)
      expect(unconfirmedHours({ unconfirmedAlertHours: h })).toBe(h);
  });

  it("explica en una línea con la palabra del giro", () => {
    expect(unconfirmedHelp("paciente")).toBe(
      "Si tu paciente no confirma antes de ese tiempo, tu equipo te avisa para que decidas si le recuerdas o liberas el espacio.",
    );
  });
});
