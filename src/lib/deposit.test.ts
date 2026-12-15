import { describe, expect, it } from "vitest";
import {
  choiceFromProfile,
  type DepositChoice,
  depositBody,
  depositError,
  depositExample,
  depositFor,
  depositLine,
  depositPatch,
  depositValues,
  pickMode,
} from "./deposit";

const none: DepositChoice = { mode: "none", percent: "", fixed: "" };

describe("anticipo", () => {
  it("cambiar de opción borra lo de la otra", () => {
    const pct = pickMode(none, "percent");
    const withPct = { ...pct, percent: "30" };
    const fixed = pickMode(withPct, "fixed");
    expect(fixed).toEqual({ mode: "fixed", percent: "", fixed: "" });
    const back = pickMode({ ...fixed, fixed: "150" }, "percent");
    expect(back).toEqual({ mode: "percent", percent: "", fixed: "" });
    expect(pickMode({ ...back, percent: "20" }, "none")).toEqual(none);
    // La misma opción no borra nada.
    expect(pickMode(withPct, "percent")).toBe(withPct);
  });

  it("porcentaje de 1 a 90 y fijo mayor que 0 y menor que el precio", () => {
    const p = (percent: string) =>
      depositError({ mode: "percent", percent, fixed: "" }, 50_000);
    expect(p("0")).not.toBeNull();
    expect(p("1")).toBeNull();
    expect(p("90")).toBeNull();
    expect(p("91")).not.toBeNull();
    expect(p("3.5")).not.toBeNull();
    const f = (fixed: string, price: number | null = 50_000) =>
      depositError({ mode: "fixed", percent: "", fixed }, price);
    expect(f("0")).not.toBeNull();
    expect(f("")).not.toBeNull();
    expect(f("499.99")).toBeNull();
    expect(f("500")).toMatch(/menor que el precio/);
    // Sin precio válido todavía no se compara.
    expect(f("900", null)).toBeNull();
  });

  it("nunca manda los dos mayores que 0", () => {
    expect(
      depositValues({ mode: "percent", percent: "30", fixed: "200" }),
    ).toEqual({ depositMinor: 0, depositPercent: 30 });
    expect(
      depositValues({ mode: "fixed", percent: "30", fixed: "200" }),
    ).toEqual({ depositMinor: 20_000, depositPercent: 0 });
    expect(depositValues(none)).toEqual({ depositMinor: 0, depositPercent: 0 });
    expect(depositBody({ depositMinor: 0, depositPercent: 0 })).toEqual({
      depositMinor: 0,
    });
    expect(depositBody({ depositMinor: 0, depositPercent: 30 })).toEqual({
      depositMinor: 0,
      depositPercent: 30,
    });
  });

  it("con porcentaje, el anticipo es esa parte del total redondeada a pesos", () => {
    expect(depositFor(50_000, { depositMinor: 0, depositPercent: 30 })).toBe(
      15_000,
    );
    // 33 % de $555 = $183.15 → $183.
    expect(depositFor(55_500, { depositMinor: 0, depositPercent: 33 })).toBe(
      18_300,
    );
    // 50 % de $55.50 = $27.75 → $28.
    expect(depositFor(5_550, { depositMinor: 0, depositPercent: 50 })).toBe(
      2_800,
    );
    // Medio peso sube: 1 % de $250 = $2.50 → $3.
    expect(depositFor(25_000, { depositMinor: 0, depositPercent: 1 })).toBe(
      300,
    );
    // Mínimo $1: 1 % de $20 = $0.20 → $1.
    expect(depositFor(2_000, { depositMinor: 0, depositPercent: 1 })).toBe(100);
    // Debe quedar menor que el total; si no, sin anticipo.
    expect(depositFor(100, { depositMinor: 0, depositPercent: 90 })).toBe(0);
    expect(
      depositFor(50_000, { depositMinor: 20_000, depositPercent: 0 }),
    ).toBe(20_000);
    expect(depositFor(50_000, { depositMinor: 0, depositPercent: 0 })).toBe(0);
  });

  it("el ejemplo usa el precio que escribió", () => {
    expect(
      depositExample(
        { mode: "percent", percent: "30", fixed: "" },
        50_000,
        "cliente",
      ),
    ).toBe("Tu cliente verá: Anticipo $150 · Total $500");
    expect(depositExample(none, 50_000, "paciente")).toBe(
      "Tu paciente verá solo el total: $500",
    );
    expect(
      depositExample(
        { mode: "fixed", percent: "", fixed: "600" },
        50_000,
        "cliente",
      ),
    ).toBeNull();
    expect(depositExample(none, null, "cliente")).toBeNull();
  });

  it("la línea del formulario lleva el anticipo explícito", () => {
    expect(depositLine({ depositMinor: 0, depositPercent: 30 }, 65_000)).toBe(
      " | anticipo 30%",
    );
    expect(
      depositLine({ depositMinor: 20_000, depositPercent: 0 }, 65_000),
    ).toBe(" | anticipo 200");
    expect(
      depositLine({ depositMinor: 20_000, depositPercent: 0 }, 15_000),
    ).toBe("");
    expect(depositLine({ depositMinor: 0, depositPercent: 0 }, 65_000)).toBe(
      "",
    );
  });

  it("lee el perfil; sin depositPercent (servidor anterior) cuenta como 0", () => {
    expect(choiceFromProfile({ depositMinor: 0 })).toEqual(none);
    expect(choiceFromProfile({ depositMinor: 20_000 })).toEqual({
      mode: "fixed",
      percent: "",
      fixed: "200",
    });
    expect(choiceFromProfile({ depositMinor: 0, depositPercent: 30 })).toEqual({
      mode: "percent",
      percent: "30",
      fixed: "",
    });
  });

  it("el cambio de perfil apaga el otro y no manda depositPercent si no se usa", () => {
    // Servidor anterior: el perfil no trae depositPercent.
    expect(
      depositPatch(
        { depositMinor: 15_000, depositPercent: 0 },
        {
          depositMinor: 20_000,
        },
      ),
    ).toEqual({ depositMinor: 15_000 });
    expect(
      depositPatch(
        { depositMinor: 0, depositPercent: 30 },
        {
          depositMinor: 20_000,
          depositPercent: 0,
        },
      ),
    ).toEqual({ depositMinor: 0, depositPercent: 30 });
    expect(
      depositPatch(
        { depositMinor: 20_000, depositPercent: 0 },
        {
          depositMinor: 0,
          depositPercent: 30,
        },
      ),
    ).toEqual({ depositMinor: 20_000, depositPercent: 0 });
    expect(
      depositPatch(
        { depositMinor: 0, depositPercent: 30 },
        {
          depositMinor: 0,
          depositPercent: 30,
        },
      ),
    ).toEqual({});
  });
});
