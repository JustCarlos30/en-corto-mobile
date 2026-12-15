import { describe, expect, it } from "vitest";
import { dictationProblem, withDictation } from "./dictation";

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
});
