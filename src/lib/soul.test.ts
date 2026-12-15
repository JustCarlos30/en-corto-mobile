import { describe, expect, it } from "vitest";
import { SOUL_DEFAULTS, SOUL_LIMITS } from "../api/soul";
import {
  normalizeSoul,
  previewMessage,
  rulesList,
  soulChanged,
  validateSoul,
  voiceHint,
} from "./soul";

describe("validateSoul", () => {
  it("acepta los valores por omisión", () => {
    expect(validateSoul(SOUL_DEFAULTS).ok).toBe(true);
  });
  it("limpia espacios y líneas vacías de las reglas", () => {
    const r = validateSoul({
      ...SOUL_DEFAULTS,
      introduction: "  Hola  ",
      rules: "  No agendo domingos \n\n  Pido anticipo de $200\n",
    });
    expect(r.ok && r.value.introduction).toBe("Hola");
    expect(r.ok && r.value.rules).toBe(
      "No agendo domingos\nPido anticipo de $200",
    );
  });
  it("respeta el límite exacto y rechaza uno más", () => {
    const at = "a".repeat(SOUL_LIMITS.introduction);
    expect(validateSoul({ ...SOUL_DEFAULTS, introduction: at }).ok).toBe(true);
    const over = validateSoul({ ...SOUL_DEFAULTS, introduction: `${at}a` });
    expect(!over.ok && over.errors.introduction).toMatch(/160/);
    const rules = validateSoul({
      ...SOUL_DEFAULTS,
      rules: "b".repeat(SOUL_LIMITS.rules + 1),
    });
    expect(!rules.ok && rules.errors.rules).toMatch(/600/);
  });
});

describe("soulChanged", () => {
  it("no cuenta espacios ni líneas vacías como cambio", () => {
    const saved = { ...SOUL_DEFAULTS, rules: "A\nB" };
    expect(soulChanged({ ...saved, rules: " A \n\nB\n" }, saved)).toBe(false);
  });
  it("detecta voz, trato, presentación y reglas", () => {
    expect(
      soulChanged({ ...SOUL_DEFAULTS, voice: "formal" }, SOUL_DEFAULTS),
    ).toBe(true);
    expect(
      soulChanged({ ...SOUL_DEFAULTS, treatment: "usted" }, SOUL_DEFAULTS),
    ).toBe(true);
    expect(
      soulChanged({ ...SOUL_DEFAULTS, introduction: "x" }, SOUL_DEFAULTS),
    ).toBe(true);
    expect(soulChanged({ ...SOUL_DEFAULTS, rules: "x" }, SOUL_DEFAULTS)).toBe(
      true,
    );
  });
});

describe("previewMessage", () => {
  it("cambia con la voz y con el trato", () => {
    const all = new Set<string>();
    for (const v of ["cercana", "formal", "directa"] as const)
      for (const t of ["tu", "usted"] as const) all.add(previewMessage(v, t));
    expect(all.size).toBe(6);
  });
  it("usa tú o usted según el trato", () => {
    expect(previewMessage("formal", "tu")).toContain("Tu cita");
    expect(previewMessage("formal", "usted")).toContain("Su cita");
    expect(voiceHint("directa", "usted")).toContain("su cita");
  });
});

describe("rulesList / normalizeSoul", () => {
  it("lista una regla por línea", () => {
    expect(rulesList("A\n\n B ")).toEqual(["A", "B"]);
  });
  it("es idempotente", () => {
    const n = normalizeSoul({ ...SOUL_DEFAULTS, rules: " a \n b" });
    expect(normalizeSoul(n)).toEqual(n);
  });
});
