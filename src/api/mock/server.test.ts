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
      new Request(`${BASE}/auth/otp/verify`, {
        method: "POST",
        body: JSON.stringify({ phone: "5512345678", code: "123456" }),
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
      new Request(`${BASE}/auth/otp/verify`, {
        method: "POST",
        body: JSON.stringify({ phone: "5512345678", code: "123456" }),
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
    expect(pending.map((c) => c.patient.alias)).toEqual(["Luis Hernández"]);
  });
});

async function signIn(server: ReturnType<typeof createMockServer>) {
  const login = await server.fetch(
    new Request(`${BASE}/auth/otp/verify`, {
      method: "POST",
      body: JSON.stringify({ phone: "5512345678", code: "123456" }),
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
      body: { text: "Recuérdale a Luis" },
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
        body: { steps: ["Recordar a Luis su pago"] },
      })
    ).json()) as { id: string };
    // Un plan nuevo reemplaza al anterior: vence.
    const second = (await (
      await req("/plans", {
        method: "POST",
        body: { steps: ["Recordar a Rosa su pago"] },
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
        body: { steps: ["Recordar a Luis su pago"] },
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
