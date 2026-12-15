import { describe, expect, it } from "vitest";
import type { ShownMessage } from "./chat-order";
import { mergeMessages } from "./chat-order";
import { plan } from "./fixtures.test-util";
import {
  parseReactions,
  planAgent,
  REACTIONS_MAX,
  teamReaction,
  toggleReaction,
} from "./reactions";

const msg = (
  id: string,
  role: ShownMessage["role"],
  at: string,
  extra: Partial<ShownMessage> = {},
): ShownMessage => ({ id, role, channel: "app", text: id, at, ...extra });

describe("reacciones de ella (solo en el teléfono)", () => {
  it("pone, cambia y quita", () => {
    let m = toggleReaction({}, "m1", "👍");
    expect(m).toEqual({ m1: "👍" });
    m = toggleReaction(m, "m1", "❤️");
    expect(m).toEqual({ m1: "❤️" });
    m = toggleReaction(m, "m1", "❤️");
    expect(m).toEqual({});
  });

  it("guarda a lo más las últimas", () => {
    let m = {};
    for (let i = 0; i < REACTIONS_MAX + 5; i++)
      m = toggleReaction(m, `m${i}`, "👍");
    expect(Object.keys(m)).toHaveLength(REACTIONS_MAX);
    expect(m).not.toHaveProperty("m0");
    expect(m).toHaveProperty(`m${REACTIONS_MAX + 4}`);
  });

  it("lee lo guardado e ignora lo raro", () => {
    expect(parseReactions('{"m1":"👍","m2":"🍕","m3":3}')).toEqual({
      m1: "👍",
    });
    expect(parseReactions("no es json")).toEqual({});
    expect(parseReactions("[]")).toEqual({});
    expect(parseReactions(null)).toEqual({});
  });
});

describe("el equipo reacciona a su mensaje", () => {
  const list = mergeMessages(
    [],
    [
      msg("m1", "operadora", "2026-12-15T16:00:00Z"),
      msg("m2", "asistente", "2026-12-15T16:00:01Z", { planId: "p1" }),
      msg("m3", "operadora", "2026-12-15T16:01:00Z"),
      msg("m4", "asistente", "2026-12-15T16:01:01Z"),
      msg("m5", "operadora", "2026-12-15T16:02:00Z"),
    ],
  );

  it("el agente del plan da 👍 mientras está por aprobar y ✅ cuando ya se hizo", () => {
    const agenda = plan("p1", {
      status: "pending",
      steps: [
        { n: 1, kind: "move", summary: "Mover", state: "pending" },
        { n: 2, kind: "event", summary: "Cita", state: "pending" },
        { n: 3, kind: "remind", summary: "Recordar", state: "pending" },
      ],
    });
    expect(teamReaction(list, "m1", new Map([["p1", agenda]]))).toMatchObject({
      emoji: "👍",
      agent: "agenda",
    });
    expect(
      teamReaction(
        list,
        "m1",
        new Map([["p1", { ...agenda, status: "done" }]]),
      ),
    ).toMatchObject({ emoji: "✅", agent: "agenda" });
  });

  it("sin conocer el plan reacciona la nube; sin propuesta, nadie", () => {
    expect(teamReaction(list, "m1", new Map())).toMatchObject({
      emoji: "👍",
      agent: "en-corto",
    });
    expect(teamReaction(list, "m3", new Map())).toBeNull();
    expect(teamReaction(list, "m5", new Map())).toBeNull();
    // A los mensajes del equipo no se les reacciona solo.
    expect(teamReaction(list, "m2", new Map())).toBeNull();
  });

  it("el agente de un plan es el de más pasos (en empate, el primero)", () => {
    expect(
      planAgent({
        steps: [
          { n: 1, kind: "remind", summary: "", state: "pending" },
          { n: 2, kind: "charge", summary: "", state: "pending" },
        ],
      }),
    ).toBe("recordatorio");
    expect(planAgent({ steps: [] })).toBe("en-corto");
  });
});
