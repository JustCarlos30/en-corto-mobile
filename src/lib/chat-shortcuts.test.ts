import { describe, expect, it } from "vitest";
import { vocab } from "./business";
import { chatShortcuts } from "./chat-shortcuts";

const base = {
  pending: 0,
  noClients: false,
  typing: false,
  dismissed: new Set<string>(),
  vocab: vocab("consultorio"),
};

describe("sugerencias del chat", () => {
  it("con algo por aprobar, lo primero es revisarlo", () => {
    const l = chatShortcuts({ ...base, pending: 3 });
    expect(l.map((c) => c.label)).toEqual([
      "Revisar lo pendiente · 3",
      "Cobra mis citas de hoy",
    ]);
    expect(l[0]?.primary).toBe(true);
    expect(l[1]?.primary).toBeUndefined();
  });

  it("cuenta nueva: primeros pasos, con la palabra del giro", () => {
    expect(
      chatShortcuts({ ...base, noClients: true }).map((c) => c.label),
    ).toEqual(["Agregar mi primer paciente", "Conectar mi calendario"]);
    expect(
      chatShortcuts({ ...base, noClients: true, vocab: vocab("clases") })[0]
        ?.label,
    ).toBe("Agregar mi primer alumno");
  });

  it("de 1 a 3, ninguna mientras escribe y la descartada no vuelve", () => {
    expect(chatShortcuts(base)).toHaveLength(3);
    expect(chatShortcuts({ ...base, typing: true })).toEqual([]);
    const l = chatShortcuts({ ...base, dismissed: new Set(["cobrar-hoy"]) });
    expect(l.map((c) => c.id)).toEqual(["recordar", "agenda"]);
    expect(l[0]?.primary).toBe(true);
  });
});
