import { describe, expect, it } from "vitest";
import {
  activeAgents,
  agentVoice,
  othersHint,
  shouldRotate,
} from "./active-agent";
import { plan } from "./fixtures.test-util";

const pending = plan("p1", {
  status: "pending",
  steps: [
    { n: 1, kind: "remind", summary: "Recordarle a *Luis*", state: "pending" },
    { n: 2, kind: "remind", summary: "Recordarle a *Ana*", state: "pending" },
    { n: 3, kind: "move", summary: "Mover a *Luis*", state: "pending" },
    { n: 4, kind: "charge", summary: "Cobrar", state: "done" },
  ],
});

describe("el agente al centro", () => {
  it("sin nada: En Corto, listo", () => {
    const list = activeAgents({
      pendingPlans: [],
      waiting: false,
      justPaid: false,
    });
    expect(list).toEqual([{ id: "en-corto", reason: "listo", pending: 0 }]);
    expect(shouldRotate(list)).toBe(false);
    expect(othersHint(list)).toBeNull();
  });

  it("con pasos por aprobar: cada agente con lo suyo, en el orden del equipo", () => {
    const list = activeAgents({
      pendingPlans: [pending, plan("p2")],
      waiting: false,
      justPaid: false,
    });
    expect(list.map((a) => [a.id, a.pending])).toEqual([
      ["agenda", 1],
      ["recordatorio", 2],
    ]);
    expect(shouldRotate(list)).toBe(true);
    expect(othersHint(list)).toBe("+1");
    expect(agentVoice(list[1] as (typeof list)[number])).toBe(
      "El Recordatorio tiene 2 recordatorios listos · por aprobar",
    );
  });

  it("mientras escribe se queda la nube, sin turnarse", () => {
    const list = activeAgents({
      pendingPlans: [pending],
      waiting: true,
      justPaid: false,
    });
    expect(list[0]).toMatchObject({ id: "en-corto", reason: "escribiendo" });
    expect(shouldRotate(list)).toBe(false);
    expect(agentVoice(list[0] as (typeof list)[number])).toBe(
      "En Corto está escribiendo…",
    );
  });

  it("cuando cae un pago, El Banco pasa al frente", () => {
    const list = activeAgents({
      pendingPlans: [],
      waiting: false,
      justPaid: true,
    });
    expect(list[0]).toMatchObject({ id: "banco", reason: "cobro" });
    expect(agentVoice(list[0] as (typeof list)[number])).toContain("¡Ya cayó!");
  });
});
