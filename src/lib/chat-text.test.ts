import { describe, expect, it } from "vitest";
import { assistantParts, boldParts, stripPlanInstructions } from "./chat-text";

const OLD = [
  "Armé esto para ti:",
  "1. *Cobrar* a Ana Pérez $500",
  "2. *Mover* cita de Luis",
  "",
  "👉 ¿Lo hago? Responde *Sí* o *No* · vence en 10 min",
  "Para elegir solo algunos: «Aprobar 1 3»",
].join("\n");

describe("stripPlanInstructions", () => {
  it("quita las líneas de WhatsApp y deja el plan", () => {
    expect(stripPlanInstructions(OLD)).toBe(
      "Armé esto para ti:\n1. *Cobrar* a Ana Pérez $500\n2. *Mover* cita de Luis",
    );
  });
  it("el texto nuevo, sin esas líneas, no cambia", () => {
    const t = "Listo, ya lo preparé.\n\nRevisa la tarjeta.";
    expect(stripPlanInstructions(t)).toBe(t);
  });
  it("solo quita líneas que empiezan así, no menciones a mitad de línea", () => {
    const t = "Dijo 👉 que sí\nPara elegir solo algunos";
    expect(stripPlanInstructions(t)).toBe("Dijo 👉 que sí");
  });
});

describe("boldParts", () => {
  it("convierte *x* en negrita", () => {
    expect(boldParts("Responde *Sí* o *No*")).toEqual([
      { text: "Responde ", bold: false },
      { text: "Sí", bold: true },
      { text: " o ", bold: false },
      { text: "No", bold: true },
    ]);
  });
  it("deja intactos los asteriscos sueltos o con espacios", () => {
    expect(boldParts("2 * 3 * 4")).toEqual([
      { text: "2 * 3 * 4", bold: false },
    ]);
    expect(boldParts("hola *")).toEqual([{ text: "hola *", bold: false }]);
  });
  it("no cruza renglones", () => {
    expect(boldParts("*a\nb*")).toEqual([{ text: "*a\nb*", bold: false }]);
  });
  it("texto vacío, sin tramos", () => {
    expect(boldParts("")).toEqual([]);
  });
});

describe("assistantParts", () => {
  it("quita instrucciones y pone negritas", () => {
    const parts = assistantParts(OLD);
    expect(parts.map((p) => p.text).join("")).not.toMatch(/[*👉]/u);
    expect(parts.filter((p) => p.bold).map((p) => p.text)).toEqual([
      "Cobrar",
      "Mover",
    ]);
  });
});
