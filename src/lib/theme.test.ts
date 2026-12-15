import { afterEach, describe, expect, it } from "vitest";
import {
  applyScheme,
  colors,
  currentScheme,
  PALETTES,
  themed,
} from "../theme/tokens";
import { parseThemePref, resolveScheme, THEME_PREFS } from "./theme";

describe("preferencia de tema", () => {
  it("lo guardado que no se reconoce cae en «el del sistema»", () => {
    expect(parseThemePref("light")).toBe("light");
    expect(parseThemePref("dark")).toBe("dark");
    expect(parseThemePref("system")).toBe("system");
    expect(parseThemePref(null)).toBe("system");
    expect(parseThemePref("azul")).toBe("system");
  });

  it("oscuro y claro mandan; el del sistema sigue al teléfono", () => {
    expect(resolveScheme("dark", "light")).toBe("dark");
    expect(resolveScheme("light", "dark")).toBe("light");
    expect(resolveScheme("system", "light")).toBe("light");
    expect(resolveScheme("system", "dark")).toBe("dark");
    // Sin dato del sistema, la cara de la marca.
    expect(resolveScheme("system", null)).toBe("dark");
    expect(resolveScheme("system", "unspecified")).toBe("dark");
  });

  it("ofrece las tres opciones", () => {
    expect(THEME_PREFS.map((p) => p.value).sort()).toEqual([
      "dark",
      "light",
      "system",
    ]);
  });
});

describe("paletas", () => {
  afterEach(() => {
    applyScheme("dark");
  });

  it("el lima de marca es el mismo en las dos; el texto con acento cambia", () => {
    expect(PALETTES.dark.accent).toBe("#c8f135");
    expect(PALETTES.light.accent).toBe("#c8f135");
    expect(PALETTES.dark.bg).toBe("#0e0f0c");
    expect(PALETTES.dark.ink).toBe("#f2f3ec");
    expect(PALETTES.light.accentText).not.toBe(PALETTES.light.accent);
  });

  it("las dos tienen los mismos tokens", () => {
    expect(Object.keys(PALETTES.light).sort()).toEqual(
      Object.keys(PALETTES.dark).sort(),
    );
  });

  it("el texto pasa AA (4.5:1) sobre el fondo y la superficie en los dos temas", () => {
    const lum = (hex: string) => {
      const c = [1, 3, 5]
        .map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255)
        .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * (c[0] ?? 0) + 0.7152 * (c[1] ?? 0) + 0.0722 * (c[2] ?? 0);
    };
    const ratio = (a: string, b: string) => {
      const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m) as [number, number];
      return (x + 0.05) / (y + 0.05);
    };
    for (const p of Object.values(PALETTES)) {
      for (const bg of [p.bg, p.surface]) {
        for (const fg of [p.ink, p.ink2, p.ink3, p.accentText, p.danger])
          expect(ratio(fg, bg), `${fg} sobre ${bg}`).toBeGreaterThanOrEqual(
            4.5,
          );
      }
      expect(ratio(p.accentInk, p.accent)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("applyScheme cambia la paleta viva y los estilos se recalculan", () => {
    const s = themed(() => ({ page: { backgroundColor: colors.bg } }));
    expect(s.page.backgroundColor).toBe(PALETTES.dark.bg);
    expect(applyScheme("light")).toBe(true);
    expect(currentScheme()).toBe("light");
    expect(colors.bg).toBe(PALETTES.light.bg);
    expect(s.page.backgroundColor).toBe(PALETTES.light.bg);
    expect(applyScheme("light")).toBe(false);
  });

  it("los estilos se arman una sola vez por paleta", () => {
    let calls = 0;
    const s = themed(() => {
      calls++;
      return { a: { color: colors.ink } };
    });
    void s.a;
    void s.a;
    expect(calls).toBe(1);
    applyScheme("light");
    void s.a;
    expect(calls).toBe(2);
  });
});
