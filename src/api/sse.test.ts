import { describe, expect, it, vi } from "vitest";
import { createMockServer } from "./mock/server";
import {
  createSseParser,
  type RawSseEvent,
  type SseFetch,
  type SseResponse,
  startEventStream,
} from "./sse";
import type { AppEvent } from "./types";

const enc = new TextEncoder();

/** Respuesta SSE que entrega `chunks` y luego cierra (como el corte de 10 min). */
function stream(chunks: string[], status = 200): SseResponse {
  const queue = chunks.map((c) => enc.encode(c));
  return {
    ok: status >= 200 && status < 300,
    status,
    body: {
      getReader: () => ({
        read: async () => {
          const value = queue.shift();
          return value ? { done: false, value } : { done: true };
        },
      }),
    },
  };
}

const ev = (id: string, type: AppEvent["type"], data: AppEvent["data"]) =>
  `id: ${id}\nevent: ${type}\ndata: ${JSON.stringify({ id, type, at: "2026-12-14T18:00:00Z", data })}\n\n`;

describe("parser SSE", () => {
  it("arma eventos aunque lleguen partidos y con \\r\\n", () => {
    const out: RawSseEvent[] = [];
    const p = createSseParser((e) => out.push(e));
    p.push(": ping\r\n\r\nid: 7\r");
    p.push('\nevent: chat.message\r\ndata: {"a"');
    p.push(":1}\r\n\r\ndata: x\ndata: y\n\n");
    expect(out).toEqual([
      { id: "7", event: "chat.message", data: '{"a":1}', retry: undefined },
      { id: undefined, event: "message", data: "x\ny", retry: undefined },
    ]);
  });
});

describe("cliente SSE", () => {
  it("manda el bearer, reconecta con Last-Event-ID y avisa de los eventos", async () => {
    const seen: Array<Record<string, string>> = [];
    const responses = [
      stream([
        ev("1", "charge.updated", { chargeId: "c1", status: "pending" }),
        ": ping\n\n",
      ]),
      stream([
        ev("2", "payment.verified", {
          chargeId: "c1",
          amountMinor: 55_000,
          alias: "Luis",
          verifiedAt: "2026-12-14T18:00:00Z",
        }),
      ]),
    ];
    const events: AppEvent[] = [];
    let client: ReturnType<typeof startEventStream> | null = null;
    const fetch: SseFetch = vi.fn(async (_url, init) => {
      seen.push(init.headers);
      const r = responses.shift();
      if (!r) {
        client?.stop();
        return stream([]);
      }
      return r;
    });
    client = startEventStream({
      url: "https://api.test/v1/events",
      fetch,
      getToken: async () => "tok",
      onUnauthorized: async () => false,
      onEvent: (e) => events.push(e),
      onReset: () => {},
      sleep: async () => {},
    });
    await client.done;
    expect(events.map((e) => e.type)).toEqual([
      "charge.updated",
      "payment.verified",
    ]);
    expect(seen[0]).toMatchObject({
      authorization: "Bearer tok",
      accept: "text/event-stream",
    });
    expect(seen[0]?.["last-event-id"]).toBeUndefined();
    expect(seen[1]?.["last-event-id"]).toBe("1");
    expect(seen[2]?.["last-event-id"]).toBe("2");
  });

  it("ante errores espera cada vez más y conserva el cursor", async () => {
    const waits: number[] = [];
    let n = 0;
    let client: ReturnType<typeof startEventStream> | null = null;
    const headers: Array<Record<string, string>> = [];
    const fetch: SseFetch = async (_u, init) => {
      headers.push(init.headers);
      n++;
      if (n === 1)
        return stream([
          ev("5", "plan.created", {
            planId: "p",
            steps: 1,
            expiresAt: "2026-12-14T19:00:00Z",
          }),
        ]);
      if (n <= 4) throw new TypeError("Network request failed");
      if (n === 5) return stream([], 503);
      client?.stop();
      return stream([]);
    };
    client = startEventStream({
      url: "u",
      fetch,
      getToken: async () => "tok",
      onUnauthorized: async () => false,
      onEvent: () => {},
      onReset: () => {},
      sleep: async (ms) => {
        waits.push(ms);
      },
    });
    await client.done;
    // 1000 tras el cierre normal; luego 1 s, 2 s, 4 s y 8 s por los errores.
    expect(waits).toEqual([1000, 1000, 2000, 4000, 8000]);
    expect(headers.slice(1).every((h) => h["last-event-id"] === "5")).toBe(
      true,
    );
  });

  it("reset: avisa para recargar por REST y sigue desde el cursor nuevo", async () => {
    const onReset = vi.fn();
    const headers: Array<Record<string, string>> = [];
    let client: ReturnType<typeof startEventStream> | null = null;
    let n = 0;
    const fetch: SseFetch = async (_u, init) => {
      headers.push(init.headers);
      n++;
      if (n === 1) return stream(["id: 90\nevent: reset\ndata: {}\n\n"]);
      client?.stop();
      return stream([]);
    };
    client = startEventStream({
      url: "u",
      fetch,
      lastEventId: "3",
      getToken: async () => "tok",
      onUnauthorized: async () => false,
      onEvent: () => {},
      onReset,
      sleep: async () => {},
    });
    await client.done;
    expect(onReset).toHaveBeenCalledOnce();
    expect(headers[0]?.["last-event-id"]).toBe("3");
    expect(headers[1]?.["last-event-id"]).toBe("90");
  });

  it("401: pide rotar tokens y reintenta; sin sesión se detiene", async () => {
    const tokens = ["viejo", "nuevo"];
    const used: string[] = [];
    const onUnauthorized = vi.fn(async () => {
      tokens.shift();
      return tokens.length > 0;
    });
    let n = 0;
    const fetch: SseFetch = async (_u, init) => {
      used.push(init.headers.authorization ?? "");
      n++;
      return n === 2 ? stream([]) : stream([], 401);
    };
    const statuses: string[] = [];
    const client = startEventStream({
      url: "u",
      fetch,
      getToken: async () => tokens[0] ?? null,
      onUnauthorized,
      onEvent: () => {},
      onReset: () => {},
      onStatus: (s) => statuses.push(s),
      sleep: async () => {},
    });
    await client.done;
    expect(used).toEqual(["Bearer viejo", "Bearer nuevo", "Bearer nuevo"]);
    expect(onUnauthorized).toHaveBeenCalledTimes(2);
    expect(statuses.at(-1)).toBe("stopped");
  });

  it("funciona de punta a punta con el mock: replay por Last-Event-ID", async () => {
    const server = createMockServer({
      baseUrl: "https://api.test/v1",
      latency: 0,
      timeScale: 0,
    });
    const verify = await server.fetch(
      new Request(`https://api.test/v1/auth/google/exchange`, {
        method: "POST",
        body: JSON.stringify({
          code: server.googleCode("5512345678"),
          verifier: "V".repeat(43),
        }),
      }),
    );
    const { accessToken } = (await verify.json()) as { accessToken: string };
    server.publish("charge.updated", { chargeId: "a", status: "pending" });
    server.publish("charge.updated", { chargeId: "b", status: "verified" });
    const got: AppEvent[] = [];
    const client = startEventStream({
      url: "https://api.test/v1/events",
      fetch: server.sseFetch,
      lastEventId: "1",
      getToken: async () => accessToken,
      onUnauthorized: async () => false,
      onEvent: (e) => {
        got.push(e);
        if (got.length === 2) client.stop();
      },
      onReset: () => {},
    });
    await new Promise((r) => setTimeout(r, 10));
    server.publish("plan.created", {
      planId: "p",
      steps: 1,
      expiresAt: "2026-12-14T19:00:00Z",
    });
    await client.done;
    expect(got.map((e) => e.id)).toEqual(["2", "3"]);
  });
});
