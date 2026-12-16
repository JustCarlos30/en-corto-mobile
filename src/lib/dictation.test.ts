import { describe, expect, it } from "vitest";
import {
  canListenContinuously,
  dictationProblem,
  listenWindow,
  NO_SPEECH_MS,
  SILENCE_MS,
  shouldAutoSend,
  withDictation,
} from "./dictation";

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

  it("la ventana de escucha: espera más al abrir y 4 s de silencio ya hablando", () => {
    expect(SILENCE_MS).toBeGreaterThanOrEqual(3000);
    expect(SILENCE_MS).toBeLessThanOrEqual(5000);
    expect(listenWindow(false)).toBe(NO_SPEECH_MS);
    expect(listenWindow(true)).toBe(SILENCE_MS);
    expect(NO_SPEECH_MS).toBeGreaterThan(SILENCE_MS);
  });

  it("escucha continua solo donde el teléfono la soporta", () => {
    expect(canListenContinuously("android", 33)).toBe(true);
    expect(canListenContinuously("android", "34")).toBe(true);
    expect(canListenContinuously("android", 31)).toBe(false);
    expect(canListenContinuously("ios", "17.4")).toBe(true);
    expect(canListenContinuously("web", 0)).toBe(true);
  });
});
