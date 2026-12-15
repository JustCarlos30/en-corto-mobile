import { describe, expect, it } from "vitest";
import { INTRO_SLIDES, nextSlide, shouldShowIntro } from "./intro";

describe("presentación antes de entrar", () => {
  it("cuatro pantallas: qué es, aprobar, CoDi por WhatsApp y ¡Ya cayó!", () => {
    expect(INTRO_SLIDES.map((s) => s.id)).toEqual([
      "equipo",
      "aprobar",
      "codi",
      "yacayo",
    ]);
    expect(INTRO_SLIDES[3]?.title).toBe("¡Ya cayó!");
    expect(INTRO_SLIDES[3]?.cast[0]).toBe("banco");
  });

  it("avanza hasta la última y ahí termina", () => {
    expect(nextSlide(0)).toBe(1);
    expect(nextSlide(3)).toBeNull();
  });

  it("solo la primera vez", () => {
    expect(shouldShowIntro(null)).toBe(true);
    expect(shouldShowIntro("1")).toBe(false);
  });
});
