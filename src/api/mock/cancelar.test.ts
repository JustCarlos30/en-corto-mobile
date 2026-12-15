// Cancelar un cobro (D24) y el aviso `payment_unanswered` (D29) en el simulador.
import { describe, expect, it } from "vitest";
import { createMockServer } from "./server";

const BASE = "https://api.test/v1";
const fresh = (over: Partial<Parameters<typeof createMockServer>[0]> = {}) =>
  createMockServer({ baseUrl: BASE, latency: 0, timeScale: 0, ...over });
type Server = ReturnType<typeof fresh>;
const tick = (ms = 40) => new Promise((r) => setTimeout(r, ms));
const json = async <T>(r: Response) => (await r.json()) as T;
interface ChargeOut {
  id: string;
  status: string;
  patient: { alias: string };
}
interface PlanOut {
  id: string;
  steps: { kind: string; summary: string; state: string; result?: string }[];
}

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
  return (path: string, init: { method?: string; body?: unknown } = {}) =>
    server.fetch(
      new Request(`${BASE}${path}`, {
        method: init.method ?? "GET",
        headers: { authorization: `Bearer ${accessToken}` },
        ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
      }),
    );
}
const motive = async (r: Response) =>
  (await json<{ error: { message: string } }>(r)).error.message;

describe("POST /charges/{id}/cancel", () => {
  it("cancela un cobro vencido (D24) y uno pendiente", async () => {
    const req = await signIn(fresh());
    const luis = (
      await json<{ items: ChargeOut[] }>(await req("/charges?status=pending"))
    ).items[0]?.id as string;
    for (const id of ["c-luis-vencido", luis]) {
      const before = await json<ChargeOut>(await req(`/charges/${id}`));
      if (id === "c-luis-vencido") expect(before.status).toBe("expired");
      const r = await req(`/charges/${id}/cancel`, { method: "POST" });
      expect(r.status).toBe(200);
      expect((await json<ChargeOut>(r)).status).toBe("cancelled");
    }
  });

  it("409 con el motivo del servidor: pagado y ya cancelado", async () => {
    const req = await signIn(fresh());
    const paid = await req("/charges/c-hoy-1/cancel", { method: "POST" });
    expect(paid.status).toBe(409);
    expect(await motive(paid)).toBe(
      "Ese cobro ya se pagó; no se puede cancelar.",
    );
    const luis = (
      await json<{ items: ChargeOut[] }>(await req("/charges?status=pending"))
    ).items[0]?.id;
    await req(`/charges/${luis}/cancel`, { method: "POST" });
    const again = await req(`/charges/${luis}/cancel`, { method: "POST" });
    expect(again.status).toBe(409);
    expect(await motive(again)).toBe("Ese cobro ya estaba cancelado.");
  });

  it("404 si no existe", async () => {
    const req = await signIn(fresh());
    const r = await req("/charges/nada/cancel", { method: "POST" });
    expect(r.status).toBe(404);
  });

  it("con el worker lento responde 202 y llega charge.updated", async () => {
    const server = fresh({ workerMs: 20 });
    const req = await signIn(server);
    const events: { type: string; data: unknown }[] = [];
    server.onEvent((e) => events.push(e));
    const r = await req("/charges/c-luis-vencido/cancel", { method: "POST" });
    expect(r.status).toBe(202);
    expect((await json<ChargeOut>(r)).status).toBe("expired");
    await tick(60);
    expect(events).toContainEqual(
      expect.objectContaining({
        type: "charge.updated",
        data: { chargeId: "c-luis-vencido", status: "cancelled" },
      }),
    );
  });
});

describe("paso Cancelar de un plan", () => {
  const post = (req: Awaited<ReturnType<typeof signIn>>, step: string) =>
    req("/plans", { method: "POST", body: { steps: [step] } });

  it("lo propone como `cancel` y al aprobar cancela el cobro", async () => {
    const req = await signIn(fresh());
    const r = await post(req, "Cancelar c-luis-vencido");
    expect(r.status).toBe(201);
    const plan = await json<PlanOut>(r);
    expect(plan.steps[0]?.kind).toBe("cancel");
    expect(plan.steps[0]?.summary).toMatch(
      /Cancelar el cobro de \*Luis Peña\*/,
    );
    const done = await json<{ plan: PlanOut }>(
      await req(`/plans/${(plan as unknown as { id: string }).id}/approve`, {
        method: "POST",
        body: {},
      }),
    );
    expect(done.plan.steps[0]?.state).toBe("done");
    expect(done.plan.steps[0]?.result).toMatch(/^Cancelé el cobro de \*Luis/);
    expect(
      (await json<ChargeOut>(await req("/charges/c-luis-vencido"))).status,
    ).toBe("cancelled");
  });

  it("422 con «Paso N: motivo» si no se puede", async () => {
    const req = await signIn(fresh());
    const paid = await post(req, "Cancelar c-hoy-1");
    expect(paid.status).toBe(422);
    expect(await motive(paid)).toBe(
      "Paso 1: Ese cobro ya se pagó; no se puede cancelar.",
    );
    expect(await motive(await post(req, "Cancelar nada"))).toBe(
      "Paso 1: no encuentro ese cobro.",
    );
  });
});

describe("aviso payment_unanswered en la demo", () => {
  it("el escenario avisa que el cobro de Luis venció sin pagarse", async () => {
    const server = fresh({ patientScenario: true });
    const req = await signIn(server);
    const alerts: { kind: string; chargeId: string }[] = [];
    server.onEvent((e) => {
      if (e.type === "patient.alert")
        alerts.push(e.data as { kind: string; chargeId: string });
    });
    const { accessToken } = (await json<{ accessToken: string }>(
      await server.fetch(
        new Request(`${BASE}/auth/google/exchange`, {
          method: "POST",
          body: JSON.stringify({
            code: server.googleCode("5512345678"),
            verifier: "V".repeat(43),
          }),
        }),
      ),
    )) as { accessToken: string };
    const stream = new AbortController();
    const res = await server.sseFetch(`${BASE}/events`, {
      headers: { authorization: `Bearer ${accessToken}` },
      signal: stream.signal,
    });
    expect(res.ok).toBe(true);
    await tick(80);
    stream.abort();
    const hit = alerts.find((a) => a.kind === "payment_unanswered");
    expect(hit).toBeDefined();
    const c = await json<ChargeOut>(await req(`/charges/${hit?.chargeId}`));
    expect(c.patient.alias).toBe("Luis Peña");
  });
});
