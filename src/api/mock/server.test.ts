import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createMockServer } from "./server";

const BASE = "https://api.test/v1";

/** Rutas y métodos del contrato (formato fijo: path a 2 espacios, método a 4). */
function contractOperations(): { method: string; path: string }[] {
  const yaml = readFileSync(
    join(__dirname, "../../../openapi/openapi.yaml"),
    "utf8",
  );
  const body = yaml.slice(
    yaml.indexOf("\npaths:\n"),
    yaml.indexOf("\ncomponents:\n"),
  );
  const ops: { method: string; path: string }[] = [];
  let path = "";
  for (const line of body.split("\n")) {
    const p = /^ {2}(\/\S*):$/.exec(line);
    if (p) path = p[1] as string;
    const m = /^ {4}(get|post|put|patch|delete):$/.exec(line);
    if (m && path) ops.push({ method: (m[1] as string).toUpperCase(), path });
  }
  return ops;
}

describe("API simulada", () => {
  it("atiende todas las operaciones del contrato", async () => {
    const server = createMockServer({
      baseUrl: BASE,
      latency: 0,
      timeScale: 0,
    });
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
    const ops = contractOperations();
    expect(ops.length).toBeGreaterThan(30);
    for (const op of ops) {
      if (op.path === "/events") continue; // SSE: lo cubre sse.test.ts
      const url = `${BASE}${op.path.replace(/\{[^}]+\}/g, "x")}`;
      const res = await server.fetch(
        new Request(url, {
          method: op.method,
          headers: { authorization: `Bearer ${accessToken}` },
          ...(op.method === "GET" || op.method === "DELETE"
            ? {}
            : { body: "{}" }),
        }),
      );
      const text = res.status === 204 ? "" : await res.text();
      expect(res.status, `${op.method} ${op.path}`).not.toBe(405);
      expect(text.includes('"No existe."'), `${op.method} ${op.path}`).toBe(
        false,
      );
    }
  });

  it("los datos de la demo son los de la landing: van 11 de 12", async () => {
    const server = createMockServer({
      baseUrl: BASE,
      latency: 0,
      timeScale: 0,
    });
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
    const day = new Date(Date.now() - 6 * 3_600_000).toISOString().slice(0, 10);
    const res = await server.fetch(
      new Request(`${BASE}/agenda?day=${day}`, {
        headers: { authorization: `Bearer ${accessToken}` },
      }),
    );
    const { items } = (await res.json()) as {
      items: {
        status: string;
        amountMinor: number;
        patient: { alias: string };
      }[];
    };
    expect(items).toHaveLength(12);
    expect(items.every((c) => c.amountMinor === 55_000)).toBe(true);
    const pending = items.filter((c) => c.status !== "verified");
    expect(pending.map((c) => c.patient.alias)).toEqual(["Luis Peña"]);
  });
});

async function signIn(server: ReturnType<typeof createMockServer>) {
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

/** Una hora en el futuro, con zona de México, como lo manda la app. */
const soon = () =>
  `${new Date(Date.now() + 3_600_000 - 6 * 3_600_000).toISOString().slice(0, 19)}-06:00`;

const tick = (ms = 5) => new Promise((r) => setTimeout(r, ms));

describe("API simulada: push y eventos del contrato final", () => {
  it("manda los tres tipos de push con su PushData y respeta las preferencias", async () => {
    const server = createMockServer({
      baseUrl: BASE,
      latency: 0,
      timeScale: 0,
    });
    const req = await signIn(server);
    const pushes: { title: string; data: Record<string, unknown> }[] = [];
    server.onPush((p) => pushes.push(p));
    const events: { type: string; data: unknown }[] = [];
    server.onEvent((e) => events.push(e));

    await req("/chat/messages", {
      method: "POST",
      body: { text: "Recuérdale a Luis Peña" },
    });
    await tick();
    const plan = pushes.find((p) => p.data.type === "plan.created");
    const chat = pushes.find((p) => p.data.type === "chat.message");
    expect(plan?.title).toBe("En Corto");
    expect(Object.keys(plan?.data ?? {}).sort()).toEqual(["planId", "type"]);
    expect(Object.keys(chat?.data ?? {}).sort()).toEqual(["messageId", "type"]);

    const planId = plan?.data.planId as string;
    const approved = await req(`/plans/${planId}/approve`, {
      method: "POST",
      body: {},
    });
    expect(approved.status).toBe(200);
    await tick();
    expect(events).toContainEqual(
      expect.objectContaining({
        type: "plan.updated",
        data: { planId, status: "done" },
      }),
    );
    const paid = pushes.find((p) => p.data.type === "payment.verified");
    expect(paid?.title).toBe("¡Ya cayó!");
    expect(Object.keys(paid?.data ?? {}).sort()).toEqual(["chargeId", "type"]);
    // El texto no lleva teléfonos.
    expect(JSON.stringify(pushes)).not.toMatch(/\d{10}/);

    await req("/notifications/preferences", {
      method: "PATCH",
      body: { chatMessage: false },
    });
    const before = pushes.length;
    await req("/chat/messages", { method: "POST", body: { text: "hola" } });
    await tick();
    expect(pushes.length).toBe(before);
  });

  it("rechazar y vencer publican plan.updated", async () => {
    const server = createMockServer({
      baseUrl: BASE,
      latency: 0,
      timeScale: 0,
    });
    const req = await signIn(server);
    const events: { type: string; data: unknown }[] = [];
    server.onEvent((e) => events.push(e));
    const first = (await (
      await req("/plans", {
        method: "POST",
        body: { steps: [`Recordar c-hoy-7 | ${soon()}`] },
      })
    ).json()) as { id: string };
    // Un plan nuevo reemplaza al anterior: vence.
    const second = (await (
      await req("/plans", {
        method: "POST",
        body: { steps: [`Recordar c-hoy-7 | ${soon()}`] },
      })
    ).json()) as { id: string };
    expect(events).toContainEqual(
      expect.objectContaining({
        type: "plan.updated",
        data: { planId: first.id, status: "expired" },
      }),
    );
    expect(
      (await req(`/plans/${second.id}/reject`, { method: "POST" })).status,
    ).toBe(204);
    expect(events).toContainEqual(
      expect.objectContaining({
        type: "plan.updated",
        data: { planId: second.id, status: "rejected" },
      }),
    );
  });

  it("si el worker no alcanza: cancelar responde 202 y llega charge.updated", async () => {
    const server = createMockServer({
      baseUrl: BASE,
      latency: 0,
      workerMs: 20,
    });
    const req = await signIn(server);
    const events: { type: string; data: unknown }[] = [];
    server.onEvent((e) => events.push(e));
    const { items } = (await (await req("/charges?status=pending")).json()) as {
      items: { id: string; status: string }[];
    };
    const id = items[0]?.id as string;
    const res = await req(`/charges/${id}/cancel`, { method: "POST" });
    expect(res.status).toBe(202);
    expect(((await res.json()) as { status: string }).status).toBe("pending");
    await tick(40);
    const after = (await (await req(`/charges/${id}`)).json()) as {
      status: string;
    };
    expect(after.status).toBe("cancelled");
    expect(events).toContainEqual(
      expect.objectContaining({
        type: "charge.updated",
        data: { chargeId: id, status: "cancelled" },
      }),
    );
  });

  it("aprobar con el worker lento deja el plan pending hasta plan.updated", async () => {
    const server = createMockServer({
      baseUrl: BASE,
      latency: 0,
      workerMs: 20,
    });
    const req = await signIn(server);
    const events: { type: string; data: unknown }[] = [];
    server.onEvent((e) => events.push(e));
    const plan = (await (
      await req("/plans", {
        method: "POST",
        body: { steps: [`Recordar c-hoy-7 | ${soon()}`] },
      })
    ).json()) as { id: string };
    const r = (await (
      await req(`/plans/${plan.id}/approve`, { method: "POST", body: {} })
    ).json()) as { plan: { status: string } };
    expect(r.plan.status).toBe("pending");
    await tick(40);
    expect(events).toContainEqual(
      expect.objectContaining({
        type: "plan.updated",
        data: { planId: plan.id, status: "done" },
      }),
    );
  });

  it("los pacientes llevan un solo id opaco (publicId), también en Charge", async () => {
    const server = createMockServer({
      baseUrl: BASE,
      latency: 0,
      timeScale: 0,
    });
    const req = await signIn(server);
    const patients = (await (await req("/patients")).json()) as {
      items: { id: string }[];
    };
    expect(patients.items.every((p) => /^[0-9a-f]{24}$/.test(p.id))).toBe(true);
    const charges = (await (await req("/charges")).json()) as {
      items: { patient: { id: string | null } }[];
    };
    const ids = new Set(patients.items.map((p) => p.id));
    expect(
      charges.items.every((c) => c.patient.id && ids.has(c.patient.id)),
    ).toBe(true);
  });
});

describe("API simulada: acciones rápidas por POST /plans", () => {
  const fresh = () =>
    createMockServer({ baseUrl: BASE, latency: 0, timeScale: 0 });
  type Req = Awaited<ReturnType<typeof signIn>>;
  const json = async <T>(r: Response) => (await r.json()) as T;
  type PlanOut = {
    id: string;
    source: string;
    steps: { kind: string; summary: string; result?: string }[];
    missing?: { query: string }[];
  };

  async function approve(req: Req, id: string) {
    return json<{ plan: PlanOut }>(
      await req(`/plans/${id}/approve`, { method: "POST", body: {} }),
    );
  }

  it("Cobrar arma un plan de la app y al aprobar crea el cobro", async () => {
    const req = await signIn(fresh());
    const day = new Date(Date.now() - 6 * 3_600_000).toISOString().slice(0, 10);
    const res = await req("/plans", {
      method: "POST",
      body: {
        steps: [`Cobrar Ana López | 650 | ${day}T20:00:00-06:00 | Consulta`],
      },
    });
    expect(res.status).toBe(201);
    const plan = await json<PlanOut>(res);
    expect(plan.source).toBe("app");
    expect(plan.steps[0]?.kind).toBe("chargeNew");
    expect(plan.steps[0]?.summary).toContain("$650");
    const done = await approve(req, plan.id);
    expect(done.plan.steps[0]?.result).toMatch(/Ana López/);
    const agenda = await json<{
      items: { patient: { alias: string }; amountMinor: number }[];
    }>(await req(`/agenda?day=${day}`));
    expect(
      agenda.items.some(
        (c) => c.patient.alias === "Ana López" && c.amountMinor === 65_000,
      ),
    ).toBe(true);
  });

  it("un paciente que no existe queda en «me falta»; sin nadie, 422", async () => {
    const req = await signIn(fresh());
    const ok = await json<PlanOut>(
      await req("/plans", {
        method: "POST",
        body: {
          steps: [
            "Cobrar Ana López | 650 | 2030-01-01T10:00:00-06:00 | Consulta",
            "Cobrar Nadie Inventado | 650 | 2030-01-01T11:00:00-06:00 | Consulta",
          ],
        },
      }),
    );
    expect(ok.steps).toHaveLength(1);
    expect(ok.missing?.map((m) => m.query)).toEqual(["Nadie Inventado"]);
    const none = await req("/plans", {
      method: "POST",
      body: {
        steps: ["Cobrar Nadie | 650 | 2030-01-01T10:00:00-06:00 | Consulta"],
      },
    });
    expect(none.status).toBe(422);
  });

  it("rechaza pasos mal formados diciendo cuál", async () => {
    const req = await signIn(fresh());
    for (const step of [
      "Cobrar Ana López | cero | mañana | Consulta",
      "Recordar c-hoy-7 | 2020-01-01T10:00:00-06:00",
      "Recordar nope | 2099-01-01T10:00:00-06:00",
      "Asistencia c-hoy-7 | tal vez",
      "haz algo",
    ]) {
      const res = await req("/plans", {
        method: "POST",
        body: { steps: [step] },
      });
      expect(res.status, step).toBe(422);
      const body = await json<{ error: { message: string } }>(res);
      expect(body.error.message).toMatch(/^Paso 1:/);
    }
  });

  it("Recordar a Luis programado: queda «Programado» y todavía no escribe ni cobra", async () => {
    const server = fresh();
    const req = await signIn(server);
    const events: { type: string; data: unknown }[] = [];
    server.onEvent((e) => events.push(e));
    const plan = await json<PlanOut>(
      await req("/plans", {
        method: "POST",
        body: { steps: [`Recordar c-hoy-7 | ${soon()}`] },
      }),
    );
    expect(plan.steps[0]?.summary).toContain("Luis Peña");
    const done = await approve(req, plan.id);
    expect(JSON.stringify(done)).toMatch(/Programado para \d\d:\d\d/);
    expect(JSON.stringify(done)).not.toMatch(/Le escribí/);
    await tick(20);
    expect(events.some((e) => e.type === "payment.verified")).toBe(false);
  });

  it("Recordarle por chat a Luis Peña: al aprobar, el banco confirma y llega payment.verified", async () => {
    const server = fresh();
    const req = await signIn(server);
    const events: { type: string; data: unknown }[] = [];
    server.onEvent((e) => events.push(e));
    await req("/chat/messages", {
      method: "POST",
      body: { text: "Recuérdale a Luis Peña" },
    });
    await tick(20);
    const plans = await json<{ items: PlanOut[] }>(
      await req("/plans?status=pending"),
    );
    const plan = plans.items.find(
      (p) => p.steps[0]?.kind === "remind",
    ) as PlanOut;
    await approve(req, plan.id);
    await tick(20);
    expect(events).toContainEqual(
      expect.objectContaining({
        type: "payment.verified",
        data: expect.objectContaining({ alias: "Luis Peña" }),
      }),
    );
  });

  it("Asistencia cambia la asistencia del cobro", async () => {
    const req = await signIn(fresh());
    const plan = await json<PlanOut>(
      await req("/plans", {
        method: "POST",
        body: { steps: ["Asistencia c-hoy-3 | falto"] },
      }),
    );
    await approve(req, plan.id);
    const c = await json<{ attendance: string }>(await req("/charges/c-hoy-3"));
    expect(c.attendance).toBe("missed");
  });

  it("reagendar por chat deja un plan con paso move y al aprobar mueve la cita", async () => {
    const server = fresh();
    const req = await signIn(server);
    await req("/chat/messages", {
      method: "POST",
      body: {
        text: "Reagenda la cita de Luis Peña (hoy 13:00) para mañana a las 11:00",
      },
    });
    await tick(20);
    const chat = await json<{ items: { role: string; planId?: string }[] }>(
      await req("/chat/messages"),
    );
    const reply = chat.items.find((m) => m.role === "asistente" && m.planId);
    expect(reply?.planId).toBeTruthy();
    const plan = await json<PlanOut>(await req(`/plans/${reply?.planId}`));
    expect(plan.steps[0]?.kind).toBe("move");
    await approve(req, plan.id);
    const c = await json<{ appointmentAt: string }>(
      await req("/charges/c-hoy-7"),
    );
    const tomorrow = new Date(Date.now() + 18 * 3_600_000)
      .toISOString()
      .slice(0, 10);
    expect(new Date(c.appointmentAt).toISOString()).toBe(
      new Date(`${tomorrow}T11:00:00-06:00`).toISOString(),
    );
  });

  it("reagendar sin día ni hora pregunta para cuándo", async () => {
    const req = await signIn(fresh());
    await req("/chat/messages", {
      method: "POST",
      body: { text: "Reagenda la cita de Luis Peña (hoy 13:00) para " },
    });
    await tick(20);
    const chat = await json<{
      items: { role: string; text: string; planId?: string }[];
    }>(await req("/chat/messages"));
    const reply = chat.items.find(
      (m) => m.role === "asistente" && /cuándo/.test(m.text),
    );
    expect(reply).toBeTruthy();
    expect(reply?.planId).toBeUndefined();
  });
});
