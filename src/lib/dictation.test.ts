import { describe, expect, it } from "vitest";
import { dictationProblem, shouldAutoSend, withDictation } from "./dictation";

describe("dictado", () => {
  it("pega lo que oye a lo que ya había escrito", () => {
    expect(withDictation("", "cobra mis citas de hoy")).toBe(
      "Cobra mis citas de hoy",
    );
    expect(withDictation("Oye ", " recuérdale a Luis")).toBe(
      "Oye recuérdale a Luis",
    );
    expect(withDictation("Hola", "")).toBe("Hola");
  });

  it("dice qué pasó solo cuando sirve", () => {
    expect(dictationProblem("no-speech")).toBeNull();
    expect(dictationProblem("aborted")).toBeNull();
    expect(dictationProblem("not-allowed")).toMatch(/permiso/);
    expect(dictationProblem("language-not-supported")).toMatch(/español/);
    expect(dictationProblem("otra-cosa")).toMatch(/escribe/);
  });

  it("se manda solo al dejar de hablar, no si lo paró a mano ni si no se oyó nada", () => {
    expect(shouldAutoSend("Cobra mis citas de hoy", false)).toBe(true);
    expect(shouldAutoSend("Cobra mis citas de hoy", true)).toBe(false);
    expect(shouldAutoSend("  ", false)).toBe(false);
  });
});
