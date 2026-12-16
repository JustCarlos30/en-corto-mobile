import { describe, expect, it } from "vitest";
import { createLiveEvents } from "./live-events";
import type { SseFetch, SseResponse } from "./sse";

const enc = new TextEncoder();

/** Entrega `chunks` y se queda abierta y muda (como un flujo vivo sin eventos). */
function openStream(chunks: string[]): SseResponse {
  const queue = chunks.map((c) => enc.encode(c));
  return {
    ok: true,
    status: 200,
    body: {
      getReader: () => ({
        read: () => {
          const value = queue.shift();
          return value
            ? Promise.resolve({ done: false, value })
            : new Promise<never>(() => {});
        },
      }),
    },
  };
}

const chatEvent = (id: string) =>
  `id: ${id}\nevent: chat.message\ndata: ${JSON.stringify({ id, type: "chat.message", at: "2026-12-15T18:00:00Z", data: { messageId: `m${id}`, role: "asistente" } })}\n\n`;

const tick = () => new Promise((r) => setTimeout(r, 0));

function setup() {
  const headers: Array<Record<string, string>> = [];
  const fetch: SseFetch = async (_u, init) => {
    headers.push(init.headers);
    return openStream(headers.length === 1 ? [chatEvent("12")] : []);
  };
  const live = createLiveEvents({
    url: "u",
    fetch,
    getToken: async () => "tok",
    onUnauthorized: async () => false,
    onEvent: () => {},
    onReset: () => {},
    sleep: async () => {},
    idleTimeoutMs: 0,
  });
  return { live, headers };
}

describe("eventos en vivo y estado de la app", () => {
  it("al volver del segundo plano reconecta de inmediato con Last-Event-ID", async () => {
    const { live, headers } = setup();
    await tick();
    expect(headers).toHaveLength(1);
    live.appState("background");
    await tick();
    expect(headers).toHaveLength(1);
    live.appState("active");
    await tick();
    expect(headers).toHaveLength(2);
    expect(headers[1]?.["last-event-id"]).toBe("12");
    live.stop();
  });

  it("al volver al frente con el flujo aún abierto (quizá mudo) lo reconecta ya", async () => {
    const { live, headers } = setup();
    await tick();
    live.appState("inactive");
    live.appState("active");
    await tick();
    await tick();
    expect(headers).toHaveLength(2);
    expect(headers[1]?.["last-event-id"]).toBe("12");
    live.stop();
  });
});
