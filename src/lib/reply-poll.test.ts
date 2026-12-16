import { describe, expect, it, vi } from "vitest";
import {
  awaitingReply,
  localId,
  mergeMessages,
  type ShownMessage,
} from "./chat-order";
import { REPLY_POLL_MS, startReplyPoll } from "./reply-poll";

const msg = (
  id: string,
  role: ShownMessage["role"],
  at: string,
  extra: Partial<ShownMessage> = {},
): ShownMessage => ({ id, role, channel: "app", text: id, at, ...extra });

/** Lo esencial de la pantalla del chat: mensajes, «Escribiendo…» y la carga por REST. */
function chatScreen(server: ShownMessage[]) {
  const echoes = new Map<string, string>([["c1", "s1"]]);
  let messages: ShownMessage[] = [
    msg(localId("c1"), "operadora", "2026-12-15T18:00:00Z", {
      status: "queued",
    }),
  ];
  let sentAt: number | null = 0;
  const loadLatest = vi.fn(async () => {
    messages = mergeMessages(messages, [...server], echoes);
    if (sentAt !== null && !awaitingReply(messages)) sentAt = null;
  });
  return {
    server,
    loadLatest,
    messages: () => messages,
    typing: () => sentAt !== null && awaitingReply(messages),
  };
}

describe("red de seguridad del chat", () => {
  it("si la respuesta llega por la consulta, quita «Escribiendo…» y deja de consultar", async () => {
    vi.useFakeTimers({ now: 0 });
    try {
      const chat = chatScreen([
        msg("s1", "operadora", "2026-12-15T18:00:00Z", { status: "queued" }),
      ]);
      const stop = startReplyPoll({
        load: chat.loadLatest,
        waiting: chat.typing,
        until: 90_000,
        now: () => Date.now(),
      });
      await vi.advanceTimersByTimeAsync(REPLY_POLL_MS);
      expect(chat.loadLatest).toHaveBeenCalledTimes(1);
      expect(chat.typing()).toBe(true);
      // El servidor contestó en ~6 s y el evento SSE nunca llegó.
      chat.server.push(msg("s2", "asistente", "2026-12-15T18:00:06Z"));
      await vi.advanceTimersByTimeAsync(REPLY_POLL_MS);
      expect(chat.loadLatest).toHaveBeenCalledTimes(2);
      expect(chat.typing()).toBe(false);
      expect(chat.messages().map((m) => m.id)).toEqual(["s2", "s1"]);
      await vi.advanceTimersByTimeAsync(REPLY_POLL_MS * 5);
      expect(chat.loadLatest).toHaveBeenCalledTimes(2);
      stop();
    } finally {
      vi.useRealTimers();
    }
  });

  it("si llegan el evento y la consulta, el mensaje no se ve dos veces", async () => {
    const chat = chatScreen([
      msg("s1", "operadora", "2026-12-15T18:00:00Z", { status: "done" }),
      msg("s2", "asistente", "2026-12-15T18:00:06Z"),
    ]);
    // El evento `chat.message` y el turno de la consulta recargan a la vez.
    await Promise.all([chat.loadLatest(), chat.loadLatest()]);
    await chat.loadLatest();
    expect(chat.messages().map((m) => m.id)).toEqual(["s2", "s1"]);
    expect(chat.typing()).toBe(false);
  });

  it("no consulta más allá de la paciencia ni cuando ya no espera", async () => {
    vi.useFakeTimers({ now: 0 });
    try {
      const load = vi.fn(async () => {});
      const stop = startReplyPoll({
        load,
        waiting: () => true,
        until: 10_000,
        now: () => Date.now(),
      });
      await vi.advanceTimersByTimeAsync(60_000);
      // A los 4 s y a los 8 s; el de 12 s ya pasa de la paciencia.
      expect(load).toHaveBeenCalledTimes(2);
      stop();
      const idle = vi.fn(async () => {});
      startReplyPoll({ load: idle, waiting: () => false, until: 1e12 });
      await vi.advanceTimersByTimeAsync(60_000);
      expect(idle).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("un fallo de red no corta la espera", async () => {
    vi.useFakeTimers({ now: 0 });
    try {
      let calls = 0;
      const load = vi.fn(async () => {
        calls++;
        if (calls === 1) throw new TypeError("Network request failed");
      });
      const stop = startReplyPoll({
        load,
        waiting: () => calls < 3,
        until: 1e12,
        now: () => Date.now(),
      });
      await vi.advanceTimersByTimeAsync(REPLY_POLL_MS * 10);
      expect(load).toHaveBeenCalledTimes(3);
      stop();
    } finally {
      vi.useRealTimers();
    }
  });
});
