import { describe, expect, it } from "vitest";
import {
  awaitingReply,
  localId,
  mergeMessages,
  replyTo,
  type ShownMessage,
} from "./chat-order";

const msg = (
  id: string,
  role: ShownMessage["role"],
  at: string,
  extra: Partial<ShownMessage> = {},
): ShownMessage => ({ id, role, channel: "app", text: id, at, ...extra });

describe("orden del chat", () => {
  it("lo más reciente primero aunque la hora venga escrita distinto", () => {
    // Como texto, «…05.120Z» < «…05Z»: así se volteaba el primer mensaje.
    const mine = msg("m1", "operadora", "2026-12-15T16:00:05Z");
    const reply = msg("m2", "asistente", "2026-12-15T16:00:05.120Z");
    const older = msg("m0", "asistente", "2026-12-15T09:59:00-06:00");
    expect(mergeMessages([], [mine, reply, older]).map((m) => m.id)).toEqual([
      "m2",
      "m1",
      "m0",
    ]);
  });

  it("en el mismo instante, primero lo de ella y luego la respuesta", () => {
    const at = "2026-12-15T16:00:00.000Z";
    const reply = msg("m9", "asistente", at);
    const mine = msg("m10", "operadora", at);
    // Lista invertida: [0] es lo de abajo (lo más nuevo).
    expect(mergeMessages([reply], [mine]).map((m) => m.id)).toEqual([
      "m9",
      "m10",
    ]);
    expect(mergeMessages([mine], [reply]).map((m) => m.id)).toEqual([
      "m9",
      "m10",
    ]);
  });

  it("con pocos mensajes el primero no cambia de lugar al llegar el eco", () => {
    const optimistic = msg(localId("c1"), "operadora", "2026-12-15T16:00:00Z", {
      clientId: "c1",
      status: "queued",
    });
    const echo = msg("m1", "operadora", "2026-12-15T16:00:00.400Z", {
      status: "queued",
    });
    const shown = mergeMessages([], [optimistic]);
    expect(shown.map((m) => m.id)).toEqual([localId("c1")]);
    const after = mergeMessages(shown, [echo], new Map([["c1", "m1"]]));
    // El pintado al enviar se va: no se ve dos veces.
    expect(after.map((m) => m.id)).toEqual(["m1"]);
  });

  it("una página vieja se acomoda abajo y no repite", () => {
    const now = [
      msg("m4", "asistente", "2026-12-15T16:00:02Z"),
      msg("m3", "operadora", "2026-12-15T16:00:01Z"),
    ];
    const older = [
      msg("m3", "operadora", "2026-12-15T16:00:01Z", { status: "done" }),
      msg("m2", "asistente", "2026-12-14T16:00:00Z"),
    ];
    const merged = mergeMessages(now, older);
    expect(merged.map((m) => m.id)).toEqual(["m4", "m3", "m2"]);
    expect(merged[1]?.status).toBe("done");
  });

  it("espera respuesta solo si lo último es de ella y no falló", () => {
    const mine = msg("m1", "operadora", "2026-12-15T16:00:00Z");
    expect(awaitingReply([mine])).toBe(true);
    expect(awaitingReply([{ ...mine, status: "failed" }])).toBe(false);
    expect(awaitingReply([{ ...mine, sendFailed: true }])).toBe(false);
    expect(
      awaitingReply([msg("m2", "asistente", "2026-12-15T16:00:01Z"), mine]),
    ).toBe(false);
    expect(awaitingReply([])).toBe(false);
  });

  it("encuentra la respuesta que siguió a su mensaje", () => {
    const list = mergeMessages(
      [],
      [
        msg("m1", "operadora", "2026-12-15T16:00:00Z"),
        msg("m2", "asistente", "2026-12-15T16:00:01Z", { planId: "p1" }),
        msg("m3", "operadora", "2026-12-15T16:00:02Z"),
      ],
    );
    expect(replyTo(list, "m1")?.id).toBe("m2");
    expect(replyTo(list, "m3")).toBeNull();
  });

  it("un mensaje del equipo que llega sin que ella haya escrito se muestra arriba", () => {
    const mine = msg("m1", "operadora", "2026-12-15T16:00:00Z");
    const team = msg("m2", "asistente", "2026-12-15T17:00:00Z");
    const shown = mergeMessages([], [mine]);
    const next = mergeMessages(shown, [team]);
    expect(next.map((m) => m.id)).toEqual(["m2", "m1"]);
    // Y sin nada previo de ella tampoco se pierde.
    expect(mergeMessages([], [team]).map((m) => m.id)).toEqual(["m2"]);
    expect(awaitingReply(next)).toBe(false);
  });
});
