import { describe, expect, it } from "vitest";
import { NOW, payment, plan } from "./fixtures.test-util";
import {
  doneByAgent,
  TEAM_ORDER,
  teamActivity,
  teamHistory,
  teamStatusLine,
} from "./team";

void NOW;

describe("equipo arriba del chat", () => {
  it("En Corto va al centro y están los seis", () => {
    expect(TEAM_ORDER).toHaveLength(6);
    expect(TEAM_ORDER[2]).toBe("en-corto");
  });

  it("nadie trabaja: el equipo está listo", () => {
    const t = teamActivity([], false);
    expect(t.every((a) => a.activity === "en-espera")).toBe(true);
    expect(teamStatusLine(t)).toMatch(/listo/);
  });

  it("En Corto escribe mientras espera su respuesta", () => {
    const t = teamActivity([], true);
    expect(t.find((a) => a.id === "en-corto")?.activity).toBe("escribiendo");
    expect(teamStatusLine(t)).toBe("En Corto está escribiendo…");
  });

  it("cada agente con pasos por aprobar «propone», con su cuenta", () => {
    const t = teamActivity(
      [
        plan("p", {
          status: "pending",
          steps: [
            { n: 1, kind: "charge", summary: "Cobrar", state: "pending" },
            { n: 2, kind: "remind", summary: "Recordar", state: "pending" },
            { n: 3, kind: "remind", summary: "Recordar", state: "pending" },
          ],
        }),
        // Un plan ya decidido no cuenta.
        plan("d", { status: "done" }),
      ],
      false,
    );
    expect(t.find((a) => a.id === "recordatorio")).toMatchObject({
      activity: "propone",
      pending: 2,
    });
    expect(t.find((a) => a.id === "en-corto")?.pending).toBe(1);
    expect(teamStatusLine(t)).toBe(
      "El Recordatorio y En Corto proponen 3 cosas · por aprobar",
    );
  });
});

describe("lo que ha hecho el equipo", () => {
  it("planes y pagos, lo más reciente primero, cada tarea con su agente", () => {
    const h = teamHistory(
      [
        plan("viejo", { createdAt: "2026-12-14T15:00:00Z" }),
        plan("nuevo", {
          createdAt: "2026-12-15T17:00:00Z",
          status: "rejected",
          steps: [
            { n: 1, kind: "move", summary: "Mover a *Ana*", state: "pending" },
            {
              n: 2,
              kind: "remember",
              summary: "Recordar anticipo",
              state: "pending",
            },
          ],
        }),
      ],
      [payment("c1", "2026-12-15T16:00:00Z")],
    );
    expect(h.map((e) => e.key)).toEqual(["plan-nuevo", "pay-c1", "plan-viejo"]);
    expect(h[0]?.tasks.map((t) => [t.agent, t.status, t.text])).toEqual([
      ["agenda", "rejected", "Mover a Ana"],
      ["memoria", "rejected", "Recordar anticipo"],
    ]);
    expect(h[1]?.tasks[0]).toMatchObject({ agent: "banco", status: "done" });
    expect(h[1]?.tasks[0]?.text).toMatch(/\$550/);
  });

  it("estados de paso: hecho, falló, omitido, vencido", () => {
    const [e] = teamHistory(
      [
        plan("x", {
          status: "done",
          steps: [
            { n: 1, kind: "charge", summary: "a", state: "done" },
            {
              n: 2,
              kind: "message",
              summary: "b",
              state: "failed",
              result: "⚠️ *Ana* no",
            },
            { n: 3, kind: "remind", summary: "c", state: "skipped" },
          ],
        }),
      ],
      [],
    );
    expect(e?.tasks.map((t) => t.status)).toEqual(["done", "failed", "off"]);
    expect(e?.tasks[0]?.label).toBe("Mandado, esperando al banco");
    expect(e?.tasks[1]?.result).toBe("⚠️ Ana no");
    const [exp] = teamHistory(
      [
        plan("v", {
          status: "expired",
          steps: [{ n: 1, kind: "charge", summary: "a", state: "pending" }],
        }),
      ],
      [],
    );
    expect(exp?.tasks[0]?.label).toBe("No se hizo");
  });

  it("cuenta lo hecho por agente", () => {
    const h = teamHistory([plan("a")], [payment("c", "2026-12-15T16:00:00Z")]);
    expect(doneByAgent(h)).toEqual({ "en-corto": 1, banco: 1 });
  });

  it("no repite un plan que llegó en dos páginas", () => {
    expect(teamHistory([plan("a"), plan("a")], [])).toHaveLength(1);
  });
});
