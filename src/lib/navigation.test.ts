import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { vocab } from "./business";
import { allShortcuts } from "./chat-shortcuts";
import { drawerMenu, TABS } from "./navigation";

const APP = join(__dirname, "..", "app");

/** «/planes?x=1» → src/app/planes.tsx (o dentro del grupo de pestañas). */
function routeExists(href: string): boolean {
  const path = href.split("?")[0]?.replace(/^\//, "") ?? "";
  return (
    existsSync(join(APP, `${path}.tsx`)) ||
    existsSync(join(APP, "(tabs)", `${path}.tsx`))
  );
}

const menu = drawerMenu(vocab("consultorio"));
const items = menu.flatMap((s) => s.items);
const hrefs = items.map((i) => i.href).filter((h): h is string => !!h);

describe("navegación", () => {
  it("abajo solo hay tres íconos y el chat es el primero", () => {
    expect(TABS.map((t) => t.name)).toEqual(["chat", "feed", "finanzas"]);
    // Sin texto en la barra, el título es el nombre accesible de cada ícono.
    expect(TABS.map((t) => t.title)).toEqual(["Chat", "Feed", "Finanzas"]);
    for (const t of TABS)
      expect(existsSync(join(APP, "(tabs)", `${t.name}.tsx`))).toBe(true);
  });

  it("«/» lleva al chat y «/mas» sigue existiendo para enlaces viejos", () => {
    expect(existsSync(join(APP, "(tabs)", "index.tsx"))).toBe(true);
    expect(existsSync(join(APP, "(tabs)", "mas.tsx"))).toBe(true);
  });

  it("cada destino del menú y de las sugerencias del chat es una ruta que existe", () => {
    const all = [
      ...hrefs,
      ...allShortcuts(vocab(null))
        .map((c) => c.href)
        .filter((h): h is string => !!h),
    ];
    expect(all.length).toBeGreaterThan(12);
    for (const h of all) expect(routeExists(h), h).toBe(true);
  });

  it("todo lo que antes era pestaña o estaba en «Más» sigue al alcance del menú", () => {
    for (const h of [
      "/feed",
      "/finanzas",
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
      "/equipo",
      "/perfil",
    ])
      expect(hrefs).toContain(h);
  });

  it("«Creación de contenido» se ve como próximamente y es lo único sin ruta", () => {
    const soon = items.filter((i) => !i.href);
    expect(soon.map((i) => i.label)).toEqual(["Creación de contenido"]);
  });

  it("dice «Por aprobar» y «Actividad del equipo», no «Planes»", () => {
    const labels = items.map((i) => i.label);
    expect(labels).toContain("Por aprobar");
    expect(labels).toContain("Actividad del equipo");
    expect(labels.some((l) => /planes/i.test(l))).toBe(false);
  });

  it("«Pacientes» sigue el giro del negocio", () => {
    const label = (k: Parameters<typeof vocab>[0]) =>
      drawerMenu(vocab(k))
        .flatMap((s) => s.items)
        .find((i) => i.href === "/pacientes")?.label;
    expect(label("consultorio")).toBe("Pacientes");
    expect(label("estudio")).toBe("Clientes");
    expect(label("clases")).toBe("Alumnos");
    expect(label(null)).toBe("Clientes");
  });

  it("las sugerencias que escriben no mandan nada solas (solo dejan borrador)", () => {
    for (const c of allShortcuts(vocab(null)))
      expect(!!c.draft !== !!c.href).toBe(true);
  });
});
