import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CHAT_SHORTCUTS } from "./chat-shortcuts";
import { MORE_MENU, TABS } from "./navigation";

const APP = join(__dirname, "..", "app");

/** «/planes» → src/app/planes.tsx (o dentro del grupo de pestañas). */
function routeExists(href: string): boolean {
  const path = href.replace(/^\//, "");
  return (
    existsSync(join(APP, `${path}.tsx`)) ||
    existsSync(join(APP, "(tabs)", `${path}.tsx`))
  );
}

describe("navegación", () => {
  it("abajo hay cuatro lugares y el chat es el primero", () => {
    expect(TABS.map((t) => t.name)).toEqual([
      "chat",
      "feed",
      "finanzas",
      "mas",
    ]);
    expect(TABS.map((t) => t.title)).toEqual([
      "Chat",
      "Feed",
      "Finanzas",
      "Más",
    ]);
    for (const t of TABS)
      expect(existsSync(join(APP, "(tabs)", `${t.name}.tsx`))).toBe(true);
  });

  it("«/» lleva al chat", () => {
    expect(existsSync(join(APP, "(tabs)", "index.tsx"))).toBe(true);
  });

  it("cada destino de «Más» y de los atajos del chat es una ruta que existe", () => {
    const hrefs = [
      ...MORE_MENU.flatMap((s) => s.items.map((i) => i.href)),
      ...CHAT_SHORTCUTS.map((c) => c.href),
    ].filter((h): h is string => !!h);
    expect(hrefs.length).toBeGreaterThan(8);
    for (const h of hrefs) expect(routeExists(h), h).toBe(true);
  });

  it("lo que antes eran pestañas sigue al alcance", () => {
    const hrefs = MORE_MENU.flatMap((s) => s.items.map((i) => i.href));
    for (const h of [
      "/planes",
      "/agenda",
      "/pacientes",
      "/cobros",
      "/ajustes",
      "/avisos",
      "/alma",
      "/conectores",
      "/apariencia",
      "/historial",
    ])
      expect(hrefs).toContain(h);
  });

  it("creación de contenido se ve, pero no lleva a ningún lado", () => {
    const item = MORE_MENU.flatMap((s) => s.items).find((i) =>
      i.label.startsWith("Creación de contenido"),
    );
    expect(item).toBeDefined();
    expect(item?.href).toBeUndefined();
    expect(item?.help).toMatch(/Próximamente/);
  });

  it("dice «Por aprobar», no «Planes»", () => {
    const labels = MORE_MENU.flatMap((s) => s.items.map((i) => i.label));
    expect(labels).toContain("Por aprobar");
    expect(labels.some((l) => /planes/i.test(l))).toBe(false);
  });

  it("los atajos que escriben no mandan nada solos (solo dejan borrador)", () => {
    for (const c of CHAT_SHORTCUTS) expect(!!c.draft !== !!c.href).toBe(true);
  });
});
