// Aviso de citas sin confirmar (D30) en el simulador.
import { describe, expect, it } from "vitest";
import { createMockServer } from "./server";

const BASE = "https://api.test/v1";
const fresh = (over: Partial<Parameters<typeof createMockServer>[0]> = {}) =>
  createMockServer({ baseUrl: BASE, latency: 0, timeScale: 0, ...over });
type Server = ReturnType<typeof fresh>;
const tick = (ms = 40) => new Promise((r) => setTimeout(r, ms));
const json = async <T>(r: Response) => (await r.json()) as T;

async function signIn(server: Server) {
  const login = await server.fetch(
    new Request(`${BASE}/auth/google/exchange`, {
      method: "POST",
      body: JSON.stringify({
        code: server.googleCode("5512345678"),
        verifier: "V".repeat(43),
      }),
    }),
  );
  const { accessToken } = (await login.json()) as { accessToken: string };
  const req = (path: string, init: { method?: string; body?: unknown } = {}) =>
    server.fetch(
      new Request(`${BASE}${path}`, {
        method: init.method ?? "GET",
        headers: { authorization: `Bearer ${accessToken}` },
        ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
      }),
    );
  return { req, accessToken };
}

describe("PATCH /me unconfirmedAlertHours", () => {
  it("lo guarda solo, lo devuelve en GET /me y no toca el perfil", async () => {
    const { req } = await signIn(fresh());
    const before = await json<{
      unconfirmedAlertHours: number;
      profile: unknown;
    }>(await req("/me"));
    expect([0, 1, 2, 3]).toContain(before.unconfirmedAlertHours);
    for (const h of [0, 3, 1]) {
      const r = await req("/me", {
        method: "PATCH",
        body: { unconfirmedAlertHours: h },
      });
      expect(r.status).toBe(200);
      expect(
        (await json<{ unconfirmedAlertHours: number }>(r))
          .unconfirmedAlertHours,
      ).toBe(h);
      const again = await json<{
        unconfirmedAlertHours: number;
        profile: unknown;
      }>(await req("/me"));
      expect(again.unconfirmedAlertHours).toBe(h);
      expect(again.profile).toEqual(before.profile);
    }
  });

  it("otro valor da 422 con el mensaje del servidor y no cambia nada", async () => {
    const { req } = await signIn(fresh());
    await req("/me", { method: "PATCH", body: { unconfirmedAlertHours: 2 } });
    for (const bad of [4, -1, 1.5, "2", null]) {
      const r = await req("/me", {
        method: "PATCH",
        body: { unconfirmedAlertHours: bad },
      });
      expect(r.status).toBe(422);
      expect(
        (await json<{ error: { message: string } }>(r)).error.message,
      ).toBe(
        "El aviso de citas sin confirmar es 0 (apagado), 1, 2 o 3 horas antes.",
      );
    }
    const me = await json<{ unconfirmedAlertHours: number }>(await req("/me"));
    expect(me.unconfirmedAlertHours).toBe(2);
  });
});

describe("aviso appointment_unconfirmed en la demo", () => {
  async function run(hours?: number) {
    const server = fresh({ patientScenario: true });
    const { req, accessToken } = await signIn(server);
    if (hours !== undefined)
      await req("/me", {
        method: "PATCH",
        body: { unconfirmedAlertHours: hours },
      });
    const alerts: {
      kind: string;
      chargeId: string;
      alias?: string;
      appointmentAt?: string;
    }[] = [];
    const chat: { messageId: string; role: string; push?: boolean }[] = [];
    server.onEvent((e) => {
      if (e.type === "patient.alert")
        alerts.push(e.data as (typeof alerts)[number]);
      if (e.type === "chat.message") chat.push(e.data as (typeof chat)[number]);
    });
    const stream = new AbortController();
    await server.sseFetch(`${BASE}/events`, {
      headers: { authorization: `Bearer ${accessToken}` },
      signal: stream.signal,
    });
    await tick(80);
    stream.abort();
    return { req, alerts, chat };
  }

  it("avisa con alias y hora, y el mensaje del equipo no manda otro push", async () => {
    const { req, alerts, chat } = await run();
    const hit = alerts.find((a) => a.kind === "appointment_unconfirmed");
    expect(hit?.alias).toBe("Toño Garza");
    expect(hit?.appointmentAt).toBeTruthy();
    const c = await json<{ status: string; appointmentAt: string }>(
      await req(`/charges/${hit?.chargeId}`),
    );
    expect(c.status).toBe("offered");
    expect(c.appointmentAt).toBe(hit?.appointmentAt);
    const team = chat.find((m) => m.push === false);
    expect(team?.role).toBe("asistente");
    const msgs = await json<{
      items: { id: string; role: string; text: string }[];
    }>(await req("/chat/messages"));
    expect(msgs.items.find((m) => m.id === team?.messageId)?.text).toContain(
      "«recuérdale»",
    );
  });

  it("apagado no avisa", async () => {
    const { alerts, chat } = await run(0);
    expect(alerts.some((a) => a.kind === "appointment_unconfirmed")).toBe(
      false,
    );
    expect(chat.some((m) => m.push === false)).toBe(false);
  });
});
