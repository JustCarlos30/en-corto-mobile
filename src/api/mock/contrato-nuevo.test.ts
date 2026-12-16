// La API simulada con el contrato nuevo: CLABE visible y reintentable,
// calendario con bearer, avisos de pacientes, varios planes pendientes y los
// pasos Mover y Mensaje con los motivos del servidor.
import { describe, expect, it } from "vitest";
import { clabeCheckDigit } from "../../lib/clabe";
import { parseConnectReturn } from "../../lib/connect";
import { createMockServer } from "./server";

const BASE = "https://api.test/v1";
const fresh = (over: Partial<Parameters<typeof createMockServer>[0]> = {}) =>
  createMockServer({ baseUrl: BASE, latency: 0, timeScale: 0, ...over });
type Server = ReturnType<typeof fresh>;
const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const json = async <T>(r: Response) => (await r.json()) as T;

async function signIn(server: Server, phone = "5512345678") {
  const login = await server.fetch(
    new Request(`${BASE}/auth/google/exchange`, {
      method: "POST",
      body: JSON.stringify({
        code: server.googleCode(phone),
        verifier: "V".repeat(43),
      }),
    }),
  );
  const { accessToken } = (await login.json()) as { accessToken: string };
  return (
    path: string,
    init: { method?: string; body?: unknown; token?: string } = {},
  ) =>
    server.fetch(
      new Request(`${BASE}${path}`, {
        method: init.method ?? "GET",
        headers: { authorization: `Bearer ${init.token ?? accessToken}` },
        ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
      }),
    );
}

describe("GET /me: clientChannel", () => {
  it("por omisión «template»; el modo «window» se pide al crear el simulador", async () => {
    const a = await signIn(fresh());
    expect(
      (await json<{ clientChannel: string }>(await a("/me"))).clientChannel,
    ).toBe("template");
    const b = await signIn(fresh({ clientChannel: "window" }));
    expect(
      (await json<{ clientChannel: string }>(await b("/me"))).clientChannel,
    ).toBe("window");
  });
});

describe("GET /me: canCharge", () => {
  it("con CLABE propia obligatoria, false mientras la CLABE no esté activa", async () => {
    const plain = await signIn(fresh());
    expect(
      (await json<{ canCharge: boolean }>(await plain("/me"))).canCharge,
    ).toBe(true);
    const a = await signIn(fresh({ requireOwnAccount: true }));
    expect((await json<{ canCharge: boolean }>(await a("/me"))).canCharge).toBe(
      true,
    );
    const first17 = "00218000123456789";
    const r = await a("/me", {
      method: "PATCH",
      body: { clabe: `${first17}${clabeCheckDigit(first17)}` },
    });
    // Cambiar la CLABE la vuelve a registrar: no se cobra hasta que se active.
    expect((await json<{ canCharge: boolean }>(r)).canCharge).toBe(false);
  });
});

type Req = Awaited<ReturnType<typeof signIn>>;
type PlanOut = {
  id: string;
  status: string;
  source: string;
  steps: {
    n: number;
    kind: string;
    summary: string;
    state: string;
    result?: string;
  }[];
};
type BankOut = {
  status: string;
  message?: string;
  canRetry?: boolean;
  reason?: string;
  codiStatus?: string;
};

const iso = (ms: number) =>
  `${new Date(ms - 6 * 3_600_000).toISOString().slice(0, 19)}-06:00`;
const DAY = 86_400_000;

async function me(req: Req) {
  return json<{ bank: BankOut }>(await req("/me"));
}

async function signUp(server: Server) {
  const req = await signIn(server, "5500000000");
  const put = await req("/signup/draft", {
    method: "PUT",
    body: {
      name: "Mariana Pérez",
      clinic: "Nutrición Pérez",
      priceMinor: 60_000,
      depositMinor: 0,
      clabe: "002180700012345670",
      holder: "Mariana Pérez Soto",
    },
  });
  expect(put.status).toBe(200);
  return req;
}

describe("CLABE: estados, rechazo y reintento", () => {
  it("el alta pasa por rechazada (con frase y canRetry), el reintento la deja activa", async () => {
    const server = fresh();
    const events: { type: string; data: unknown }[] = [];
    server.onEvent((e) => events.push(e));
    const req = await signUp(server);
    const confirm = await req("/signup/confirm", { method: "POST" });
    expect(confirm.status).toBe(200);
    const first = (await json<{ bank: BankOut }>(confirm)).bank;
    expect(first.status).toBe("por-registrar");
    expect(first.canRetry).toBe(false);
    expect(first.message).toBeTruthy();

    await tick();
    const rejected = (await me(req)).bank;
    expect(rejected.status).toBe("rechazada");
    expect(rejected.canRetry).toBe(true);
    expect(rejected.reason).toBe("INVALID_CLABE");
    expect(rejected.codiStatus).toBe("ERROR");
    expect(rejected.message).toMatch(/rechazó/);
    expect(events).toContainEqual(
      expect.objectContaining({
        type: "bank.updated",
        data: { status: "rechazada" },
      }),
    );

    const retry = await req("/me/bank/retry", { method: "POST" });
    expect(retry.status).toBe(202);
    expect((await json<{ bank: BankOut }>(retry)).bank.status).toBe(
      "por-registrar",
    );
    // En fila: otro reintento no cambia nada (202).
    expect((await req("/me/bank/retry", { method: "POST" })).status).toBe(202);

    await tick(80);
    expect((await me(req)).bank.status).toBe("activa");
    const states = events
      .filter((e) => e.type === "bank.updated")
      .map((e) => (e.data as { status: string }).status);
    expect(states).toEqual(["rechazada", "pendiente", "activa"]);
    // `registrando` nunca se avisa.
    expect(states).not.toContain("registrando");
  });

  it("una cuenta activa no se reintenta: 409", async () => {
    const req = await signIn(fresh());
    expect((await me(req)).bank.status).toBe("activa");
    expect((await req("/me/bank/retry", { method: "POST" })).status).toBe(409);
  });

  it("corregir la CLABE con PATCH /me la vuelve a registrar y queda activa", async () => {
    const server = fresh();
    const req = await signUp(server);
    await req("/signup/confirm", { method: "POST" });
    await tick();
    expect((await me(req)).bank.status).toBe("rechazada");
    const first17 = "01218001543216789";
    const clabe = `${first17}${clabeCheckDigit(first17)}`;
    const patch = await req("/me", { method: "PATCH", body: { clabe } });
    expect(patch.status).toBe(200);
    expect((await json<{ bank: BankOut }>(patch)).bank.status).toBe(
      "por-registrar",
    );
    await tick(80);
    // Corregida, el banco no vuelve a rechazarla.
    expect((await me(req)).bank.status).toBe("activa");
  });
});

describe("calendario con bearer", () => {
  async function start(req: Req, server: Server, ret = "app") {
    const r = await req("/connections/google-calendar/connect", {
      method: "POST",
      body: { return: ret },
    });
    expect(r.status).toBe(200);
    const out = await json<{ url: string; binding: string; expiresAt: string }>(
      r,
    );
    expect(out.binding).toHaveLength(43);
    expect(out.url).toContain("state=");
    return { ...out, server };
  }

  it("connect exige return; con return responde url, binding y expiresAt", async () => {
    const server = fresh();
    const req = await signIn(server);
    expect(
      (await req("/connections/google-calendar/connect", { method: "POST" }))
        .status,
    ).toBe(400);
    expect(
      (
        await req("/connections/google-calendar/connect", {
          method: "POST",
          body: { return: "https://evil.example" },
        })
      ).status,
    ).toBe(400);
    await start(req, server);
  });

  it("viaje completo: autorizado → complete → conectada", async () => {
    const server = fresh();
    const req = await signIn(server);
    const { url, binding } = await start(req, server);
    const back = server.authorize(url, "autorizado");
    const ret = parseConnectReturn(back);
    expect(ret.result).toBe("autorizado");
    if (ret.result !== "autorizado") return;
    const done = await req("/connections/google-calendar/complete", {
      method: "POST",
      body: { state: ret.state, ticket: ret.ticket, binding },
    });
    expect(done.status).toBe(200);
    expect(
      (await json<{ connection: { state: string; account?: string } }>(done))
        .connection.state,
    ).toBe("active");
    const list = await json<{ items: { state: string }[] }>(
      await req("/connections"),
    );
    expect(list.items[0]?.state).toBe("active");

    // Ya conectada: otro connect y otro complete responden 409.
    expect(
      (
        await req("/connections/google-calendar/connect", {
          method: "POST",
          body: { return: "app" },
        })
      ).status,
    ).toBe(409);
  });

  it("cancelado y vencido no traen state ni ticket", async () => {
    const server = fresh();
    const req = await signIn(server);
    const a = await start(req, server);
    expect(parseConnectReturn(server.authorize(a.url, "cancelado"))).toEqual({
      result: "cancelado",
      provider: "google-calendar",
    });
    const b = await start(req, server);
    expect(parseConnectReturn(server.authorize(b.url, "vencido"))).toEqual({
      result: "vencido",
      provider: "google-calendar",
    });
  });

  it("422 si el binding es otro, si ya se usó o si es de otra sesión; 400 sin campos", async () => {
    const server = fresh();
    const req = await signIn(server);
    const { url, binding } = await start(req, server);
    const ret = parseConnectReturn(server.authorize(url, "autorizado"));
    if (ret.result !== "autorizado") throw new Error("x");
    const body = { state: ret.state, ticket: ret.ticket, binding };
    const path = "/connections/google-calendar/complete";

    expect(
      (
        await req(path, {
          method: "POST",
          body: { ...body, binding: "x".repeat(43) },
        })
      ).status,
    ).toBe(422);
    expect((await req(path, { method: "POST", body: {} })).status).toBe(400);

    // Otra sesión del mismo teléfono: no es la que empezó.
    const other = await signIn(server);
    expect((await other(path, { method: "POST", body })).status).toBe(422);

    expect((await req(path, { method: "POST", body })).status).toBe(200);
    // Un solo uso (aunque ahora además está conectada: nunca vuelve a canjearse).
    const again = await req(path, { method: "POST", body });
    expect([409, 422]).toContain(again.status);
  });

  it("después de 5 min de la vuelta ya no se completa", async () => {
    let t = Date.now();
    const server = fresh({ now: () => t });
    const req = await signIn(server);
    const { url, binding } = await start(req, server);
    const ret = parseConnectReturn(server.authorize(url, "autorizado"));
    if (ret.result !== "autorizado") throw new Error("x");
    t += 5 * 60_000 + 1000;
    const r = await req("/connections/google-calendar/complete", {
      method: "POST",
      body: { state: ret.state, ticket: ret.ticket, binding },
    });
    expect(r.status).toBe(422);
  });

  it("las vueltas web y app-link usan su propia llave", async () => {
    const server = fresh();
    const req = await signIn(server);
    const web = await start(req, server, "web");
    expect(server.authorize(web.url, "cancelado")).toMatch(
      /^https:\/\/.*\/app\/#conexion=cancelado/,
    );
    const link = await start(req, server, "app-link");
    expect(server.authorize(link.url, "cancelado")).toMatch(
      /\/app\/conexion#conexion=cancelado/,
    );
  });
});

describe("avisos del paciente", () => {
  it("publica patient.alert con solo ids y manda push según la preferencia", async () => {
    const server = fresh();
    const req = await signIn(server);
    const events: { type: string; data: Record<string, unknown> }[] = [];
    server.onEvent((e) => events.push(e as never));
    const pushes: { title: string; data: Record<string, unknown> }[] = [];
    server.onPush((p) => pushes.push(p));

    server.patientAlert("c-hoy-7", "payment_unknown");
    expect(events.at(-1)).toMatchObject({
      type: "patient.alert",
      data: { chargeId: "c-hoy-7", kind: "payment_unknown" },
    });
    expect(Object.keys(pushes.at(-1)?.data ?? {}).sort()).toEqual([
      "chargeId",
      "kind",
      "type",
    ]);
    expect(JSON.stringify(pushes)).not.toMatch(/\d{10}/);

    const prefs = await json<Record<string, boolean>>(
      await req("/notifications/preferences"),
    );
    expect(prefs.patientAlert).toBe(true);
    await req("/notifications/preferences", {
      method: "PATCH",
      body: { patientAlert: false },
    });
    const before = pushes.length;
    server.patientAlert("c-hoy-7", "patient_message");
    expect(pushes.length).toBe(before);
    expect(events.at(-1)?.data.kind).toBe("patient_message");
  });

  it("el flujo de un cobro nuevo avisa pago enviado y asistencia confirmada", async () => {
    const server = fresh();
    const req = await signIn(server);
    const kinds: string[] = [];
    server.onEvent((e) => {
      if (e.type === "patient.alert")
        kinds.push((e.data as { kind: string }).kind);
    });
    const plan = await json<PlanOut>(
      await req("/plans", {
        method: "POST",
        body: {
          steps: [
            `Cobrar Ana López | 650 | ${iso(Date.now() + DAY)} | Consulta`,
          ],
        },
      }),
    );
    await req(`/plans/${plan.id}/approve`, { method: "POST", body: {} });
    await tick(40);
    expect(kinds).toEqual(["payment_sent", "attendance_confirmed"]);
  });
});

describe("varios planes pendientes", () => {
  it("el pedido de un paciente convive con el plan de la operadora", async () => {
    const server = fresh();
    const req = await signIn(server);
    const events: { type: string; data: Record<string, unknown> }[] = [];
    server.onEvent((e) => events.push(e as never));
    const pushes: { data: Record<string, unknown> }[] = [];
    server.onPush((p) => pushes.push(p));

    const mine = await json<PlanOut>(
      await req("/plans", {
        method: "POST",
        body: { steps: ["Asistencia c-hoy-3 | asistio"] },
      }),
    );
    const theirs = server.patientRequestsMove("c-hoy-12");
    expect(theirs?.source).toBe("patient");

    const pending = await json<{ items: PlanOut[] }>(
      await req("/plans?status=pending"),
    );
    const ids = pending.items.map((p) => p.id);
    expect(ids).toContain(mine.id);
    expect(ids).toContain(theirs?.id);

    // El aviso lleva el plan y no manda un segundo push (ya avisa plan.created).
    const alert = events.find(
      (e) => e.type === "patient.alert" && e.data.kind === "move_requested",
    );
    expect(alert?.data.planId).toBe(theirs?.id);
    const pushTypes = pushes.map((p) => p.data.type);
    expect(pushTypes.filter((t) => t === "plan.created")).toHaveLength(2);
    expect(pushTypes).not.toContain("patient.alert");
  });

  it("un plan nuevo de la operadora reemplaza solo al suyo: el viejo da 409, el del paciente sigue", async () => {
    const server = fresh();
    const req = await signIn(server);
    const old = await json<PlanOut>(
      await req("/plans", {
        method: "POST",
        body: { steps: ["Asistencia c-hoy-3 | asistio"] },
      }),
    );
    const patientPlan = server.patientRequestsMove("c-hoy-12");
    const next = await json<PlanOut>(
      await req("/plans", {
        method: "POST",
        body: { steps: ["Asistencia c-hoy-4 | asistio"] },
      }),
    );
    const stale = await req(`/plans/${old.id}/approve`, {
      method: "POST",
      body: {},
    });
    expect(stale.status).toBe(409);
    expect(
      (await req(`/plans/${old.id}/reject`, { method: "POST" })).status,
    ).toBe(409);
    const stillThere = await json<PlanOut>(
      await req(`/plans/${patientPlan?.id}`),
    );
    expect(stillThere.status).toBe("pending");
    expect(
      (await req(`/plans/${next.id}/approve`, { method: "POST", body: {} }))
        .status,
    ).toBe(200);
    expect(
      (
        await req(`/plans/${patientPlan?.id}/approve`, {
          method: "POST",
          body: {},
        })
      ).status,
    ).toBe(200);
  });

  it("otro pedido del mismo paciente reemplaza al anterior", async () => {
    const server = fresh();
    const req = await signIn(server);
    const a = server.patientRequestsMove("c-hoy-12");
    const b = server.patientRequestsMove("c-hoy-12");
    expect(
      (await req(`/plans/${a?.id}/approve`, { method: "POST", body: {} }))
        .status,
    ).toBe(409);
    expect((await req(`/plans/${b?.id}`)).status).toBe(200);
  });

  it("rechazar el pedido del paciente avisa move_released", async () => {
    const server = fresh();
    const req = await signIn(server);
    const kinds: string[] = [];
    server.onEvent((e) => {
      if (e.type === "patient.alert")
        kinds.push((e.data as { kind: string }).kind);
    });
    const p = server.patientRequestsMove("c-hoy-12");
    await req(`/plans/${p?.id}/reject`, { method: "POST" });
    expect(kinds).toEqual(["move_requested", "move_released"]);
  });

  it("aprobar el pedido del paciente después de que la operadora movió la cita falla con aviso", async () => {
    const server = fresh();
    const req = await signIn(server);
    const p = server.patientRequestsMove("c-hoy-12");
    const mine = await json<PlanOut>(
      await req("/plans", {
        method: "POST",
        body: { steps: [`Mover c-hoy-12 | ${iso(Date.now() + 2 * DAY)}`] },
      }),
    );
    await req(`/plans/${mine.id}/approve`, { method: "POST", body: {} });
    const done = await json<{ plan: PlanOut }>(
      await req(`/plans/${p?.id}/approve`, { method: "POST", body: {} }),
    );
    expect(done.plan.steps[0]?.state).toBe("failed");
    expect(done.plan.steps[0]?.result).toBe("⚠️ Esa cita ya no se puede mover.");
  });
});

describe("Mover", () => {
  const post = (req: Req, step: string) =>
    req("/plans", { method: "POST", body: { steps: [step] } });
  const motive = async (r: Response) =>
    (await json<{ error: { message: string } }>(r)).error.message;

  it("mueve una cita pagada sin tocar el cobro y avisa si no hay ventana", async () => {
    const server = fresh();
    const req = await signIn(server);
    const before = await json<{ status: string; amountMinor: number }>(
      await req("/charges/c-hoy-1"),
    );
    const at = iso(Date.now() + 3 * DAY);
    const res = await post(req, `Mover c-hoy-1 | ${at}`);
    expect(res.status).toBe(201);
    const plan = await json<PlanOut>(res);
    expect(plan.source).toBe("app");
    expect(plan.steps[0]?.kind).toBe("move");
    const done = await json<{ plan: PlanOut }>(
      await req(`/plans/${plan.id}/approve`, { method: "POST", body: {} }),
    );
    const step = done.plan.steps[0];
    expect(step?.state).toBe("done");
    // Ana López no ha escrito: el paso queda hecho, con el aviso de que no se le avisó.
    expect(step?.result).toMatch(/⚠️ No le avisé a \*Ana López\*/);
    expect(step?.result).toMatch(/Avísale tú del nuevo horario\./);
    const after = await json<{
      status: string;
      amountMinor: number;
      appointmentAt: string;
    }>(await req("/charges/c-hoy-1"));
    expect(after.status).toBe(before.status);
    expect(after.amountMinor).toBe(before.amountMinor);
    expect(Date.parse(after.appointmentAt)).toBe(Date.parse(at));
  });

  it("si ella escribió hace poco, se le avisa", async () => {
    const server = fresh();
    const req = await signIn(server);
    const plan = await json<PlanOut>(
      await post(req, `Mover c-hoy-12 | ${iso(Date.now() + 3 * DAY)}`),
    );
    const done = await json<{ plan: PlanOut }>(
      await req(`/plans/${plan.id}/approve`, { method: "POST", body: {} }),
    );
    expect(done.plan.steps[0]?.result).toMatch(/Le avisé a Valeria Soto\./);
    expect(done.plan.steps[0]?.result).not.toMatch(/⚠️/);
  });

  it.each([
    [
      "2020-01-01T10:00:00-06:00",
      "c-hoy-1",
      /^Paso 1: la nueva fecha de la cita ya pasó\.$/,
    ],
    [null, "no-existe", /^Paso 1: esa cita no existe o no es tuya\.$/],
  ])("422 con el motivo del servidor (%s)", async (at, id, re) => {
    const req = await signIn(fresh());
    const r = await post(req, `Mover ${id} | ${at ?? iso(Date.now() + DAY)}`);
    expect(r.status).toBe(422);
    expect(await motive(r)).toMatch(re);
  });

  it("canceladas, cerradas y la misma fecha", async () => {
    // Reloj fijo (mediodía en México): las citas de hoy dependen de la hora
    // (c-hoy-4 es a las 11:00) y con el reloj real la prueba cambiaba de
    // respuesta según la hora a la que corría.
    const now = Date.parse("2026-06-15T14:00:00-06:00");
    const server = fresh({ now: () => now });
    const req = await signIn(server);
    const at = iso(now + 3 * DAY);
    // Cerrada: asistió.
    const a = await json<PlanOut>(
      await post(req, "Asistencia c-hoy-2 | asistio"),
    );
    await req(`/plans/${a.id}/approve`, { method: "POST", body: {} });
    expect(await motive(await post(req, `Mover c-hoy-2 | ${at}`))).toMatch(
      /^Paso 1: esa cita ya se cerró \(se registró si asistió o faltó\); no se puede mover\.$/,
    );
    // Cancelada.
    const b = await json<PlanOut>(
      await post(req, "Asistencia c-hoy-3 | cancelada"),
    );
    await req(`/plans/${b.id}/approve`, { method: "POST", body: {} });
    expect(await motive(await post(req, `Mover c-hoy-3 | ${at}`))).toBe(
      "Paso 1: esa cita está cancelada.",
    );
    // Misma fecha y hora.
    const c = await json<{ appointmentAt: string }>(
      await req("/charges/c-hoy-4"),
    );
    expect(
      await motive(
        await post(
          req,
          `Mover c-hoy-4 | ${new Date(c.appointmentAt).toISOString()}`,
        ),
      ),
    ).toBe("Paso 1: la nueva fecha de la cita ya pasó.");
    const future = await json<PlanOut>(
      await post(req, `Mover c-hoy-5 | ${at}`),
    );
    await req(`/plans/${future.id}/approve`, { method: "POST", body: {} });
    expect(await motive(await post(req, `Mover c-hoy-5 | ${at}`))).toBe(
      "Paso 1: esa cita ya está en esa fecha y hora.",
    );
  });

  it("la misma cita dos veces en un plan y fechas sin zona", async () => {
    const req = await signIn(fresh());
    const at = iso(Date.now() + 3 * DAY);
    const dup = await req("/plans", {
      method: "POST",
      body: {
        steps: [
          `Mover c-hoy-1 | ${at}`,
          `Mover c-hoy-1 | ${iso(Date.now() + 4 * DAY)}`,
        ],
      },
    });
    expect(await motive(dup)).toBe(
      "Paso 2: esa cita ya se mueve en este plan.",
    );
    const bad = await post(req, "Mover c-hoy-1 | 2030-01-01T10:00");
    expect(bad.status).toBe(422);
    expect(await motive(bad)).toMatch(/con zona/);
  });

  it("si la cita se cancela antes de aprobar, el paso falla sin mover nada", async () => {
    const server = fresh();
    const req = await signIn(server);
    const at = iso(Date.now() + 3 * DAY);
    const plan = await json<PlanOut>(await post(req, `Mover c-hoy-1 | ${at}`));
    const cancel = await json<PlanOut>(
      await post(req, "Asistencia c-hoy-1 | cancelada"),
    );
    // El plan nuevo reemplaza al anterior (mismo carril): se prueba en el mismo plan.
    expect(
      (await req(`/plans/${plan.id}/approve`, { method: "POST", body: {} }))
        .status,
    ).toBe(409);
    await req(`/plans/${cancel.id}/approve`, { method: "POST", body: {} });
    const again = await post(req, `Mover c-hoy-1 | ${at}`);
    expect(await motive(again)).toBe("Paso 1: esa cita está cancelada.");
  });
});

describe("Mensaje", () => {
  const post = (req: Req, ...steps: string[]) =>
    req("/plans", { method: "POST", body: { steps } });
  const motive = async (r: Response) =>
    (await json<{ error: { message: string } }>(r)).error.message;
  // Luis Peña (5555010007) y Valeria Soto (5555010012) escribieron hace poco.
  const LUIS = "5555010007";
  const VALERIA = "5555010012";
  const ANA = "5555010001";

  it("manda un mensaje dentro de la ventana de 24 h", async () => {
    const req = await signIn(fresh());
    const r = await post(
      req,
      `Mensaje ${LUIS} | Hola Luis, ¿te queda bien a las 5?`,
    );
    expect(r.status).toBe(201);
    const plan = await json<PlanOut>(r);
    expect(plan.steps[0]?.kind).toBe("message");
    expect(plan.steps[0]?.summary).toContain("Luis Peña");
    expect(plan.steps[0]?.summary).toContain("¿te queda bien a las 5?");
    const done = await json<{ plan: PlanOut }>(
      await req(`/plans/${plan.id}/approve`, { method: "POST", body: {} }),
    );
    expect(done.plan.steps[0]?.state).toBe("done");
    expect(done.plan.steps[0]?.result).toBe("Le escribí a Luis Peña.");
  });

  it("ventana cerrada: 422 con el motivo, textual", async () => {
    const req = await signIn(fresh());
    const r = await post(req, `Mensaje ${ANA} | Hola`);
    expect(r.status).toBe(422);
    expect(await motive(r)).toMatch(
      /^Paso 1: la ventana de 24 h de WhatsApp con \*Ana López\* está cerrada: /,
    );
  });

  it("si el paciente escribe después, ya se le puede escribir", async () => {
    const server = fresh();
    const req = await signIn(server);
    expect((await post(req, `Mensaje ${ANA} | Hola`)).status).toBe(422);
    server.patientWrites("665f1c2a9b3e4d0000000001");
    expect((await post(req, `Mensaje ${ANA} | Hola`)).status).toBe(201);
  });

  it("sin consentimiento, sin paciente, mensaje largo y apagado", async () => {
    const req = await signIn(fresh());
    expect(await motive(await post(req, "Mensaje 5555010014 | Hola"))).toMatch(
      /consentimiento/,
    );
    expect(await motive(await post(req, "Mensaje 5559999999 | Hola"))).toMatch(
      /no encuentro a ese paciente/,
    );
    expect(
      await motive(await post(req, `Mensaje ${LUIS} | ${"a".repeat(251)}`)),
    ).toMatch(/^Paso 1: el mensaje pasa de 250 caracteres\.$/);
    const off = await signIn(fresh({ messagesEnabled: false }));
    expect(await motive(await post(off, `Mensaje ${LUIS} | Hola`))).toBe(
      "Paso 1: los mensajes a pacientes no están activados en este consultorio.",
    );
  });

  it("uno por paciente y hasta 3 por plan", async () => {
    const server = fresh();
    const req = await signIn(server);
    server.patientWrites("665f1c2a9b3e4d0000000001");
    server.patientWrites("665f1c2a9b3e4d0000000002");
    const ok3 = await post(
      req,
      `Mensaje ${LUIS} | a`,
      `Mensaje ${VALERIA} | b`,
      `Mensaje ${ANA} | c`,
    );
    expect(ok3.status).toBe(201);
    expect(
      await motive(
        await post(req, `Mensaje ${LUIS} | a`, `Mensaje ${LUIS} | b`),
      ),
    ).toBe("Paso 2: ya le escribes a ese paciente en este plan.");
    expect(
      await motive(
        await post(
          req,
          `Mensaje ${LUIS} | a`,
          `Mensaje ${VALERIA} | b`,
          `Mensaje ${ANA} | c`,
          "Mensaje 5555010002 | d",
        ),
      ),
    ).toMatch(/^Paso 4: /);
  });

  it("al ejecutar se revisa de nuevo: si la ventana se cerró el paso falla y no se manda", async () => {
    let t = Date.now();
    const server = fresh({ now: () => t });
    const req = await signIn(server);
    // Escribió hace 23 h 55 min: al proponer se puede, 10 min después ya no.
    server.patientWrites(
      "665f1c2a9b3e4d0000000001",
      23 * 3_600_000 + 55 * 60_000,
    );
    const plan = await json<PlanOut>(await post(req, `Mensaje ${ANA} | Hola`));
    t += 10 * 60_000;
    const done = await json<{ plan: PlanOut }>(
      await req(`/plans/${plan.id}/approve`, { method: "POST", body: {} }),
    );
    expect(done.plan.steps[0]?.state).toBe("failed");
    expect(done.plan.steps[0]?.result).toMatch(
      /^⚠️ No le escribí a \*Ana López\*: la ventana de 24 h/,
    );
  });
});

describe("503 unavailable", () => {
  it("cualquier ruta responde 503 con Retry-After", async () => {
    const server = fresh();
    const req = await signIn(server);
    server.setUnavailable(true);
    const r = await req("/me");
    expect(r.status).toBe(503);
    expect(r.headers.get("retry-after")).toBe("60");
    expect((await json<{ error: { code: string } }>(r)).error.code).toBe(
      "unavailable",
    );
    server.setUnavailable(false);
    expect((await req("/me")).status).toBe(200);
  });
});

describe("cuenta nueva y asistente de la landing", () => {
  const chat = async (req: Req, text: string) => {
    await req("/chat/messages", { method: "POST", body: { text } });
    await tick();
    const list = await json<{
      items: { text: string; planId?: string; role: string }[];
    }>(await req("/chat/messages"));
    return list.items.find((m) => m.role === "asistente") as {
      text: string;
      planId?: string;
    };
  };
  const plan = async (req: Req, id: string) =>
    (await json<{ plan: PlanOut }>(await req(`/plans/${id}`))).plan ??
    ((await json<PlanOut>(await req(`/plans/${id}`))) as PlanOut);

  it("una cuenta nueva empieza vacía; la demo trae el consultorio de ejemplo", async () => {
    const server = fresh({ patientScenario: true });
    const req = await signUp(server);
    await req("/signup/confirm", { method: "POST" });
    const patients = await json<{ items: unknown[] }>(await req("/patients"));
    const charges = await json<{ items: unknown[] }>(await req("/charges"));
    const plans = await json<{ items: unknown[] }>(await req("/plans"));
    expect(patients.items).toHaveLength(0);
    expect(charges.items).toHaveLength(0);
    expect(plans.items).toHaveLength(0);
    const demo = await signIn(fresh());
    const dp = await json<{ items: unknown[] }>(
      await demo("/patients?limit=50"),
    );
    expect(dp.items.length).toBeGreaterThanOrEqual(12);
    const prof = await json<{ profile: { name: string } }>(await demo("/me"));
    expect(prof.profile.name).toBe("Mariana Lozano");
  });

  it("«Recuerda que el anticipo siempre es de $200» guarda un dato, no escribe a nadie", async () => {
    const server = fresh();
    const req = await signIn(server);
    const r = await chat(req, "Recuerda que el anticipo siempre es de $200");
    expect(r.planId).toBeTruthy();
    const p = await plan(req, r.planId as string);
    expect(p.steps.map((s) => s.kind)).toEqual(["remember"]);
    await req(`/plans/${r.planId}/approve`, { method: "POST", body: {} });
    const mem = await json<{ items: { fact: string }[] }>(await req("/memory"));
    expect(mem.items[0]?.fact).toMatch(/anticipo siempre es de \$200/i);
  });

  it("«Recuérdale a Luis» pregunta cuál, y con el nombre completo arma el recordatorio", async () => {
    const server = fresh();
    const req = await signIn(server);
    const ask = await chat(req, "Recuérdale a Luis");
    expect(ask.text).toMatch(/¿Cuál Luis\?/);
    expect(ask.text).toContain("Luis Peña");
    expect(ask.text).toContain("Luis Ramírez");
    expect(ask.planId).toBeUndefined();
    const r = await chat(req, "Luis Peña");
    expect(r.planId).toBeTruthy();
    const p = await plan(req, r.planId as string);
    expect(p.steps.map((s) => s.kind)).toEqual(["remind"]);
    expect(p.steps[0]?.summary).toContain("Luis Peña");
  });

  it("nunca le escribe ni le cobra a quien ya pagó", async () => {
    const server = fresh();
    const req = await signIn(server);
    const r = await chat(req, "Recuérdale a Ana López");
    expect(r.planId).toBeUndefined();
    expect(r.text).toMatch(/ya pagó/);
    const c = await chat(req, "Cobra mis citas de hoy");
    expect(c.planId).toBeUndefined();
    expect(c.text).toMatch(/11 ya pagaron/);
  });

  it("agendar por chat crea la cita sin cobrar; luego «cobra mis citas de hoy» manda solo ese cobro", async () => {
    const server = fresh({ workerMs: 0 });
    const req = await signIn(server);
    const r = await chat(req, "Agenda a Fernanda Cruz hoy a las 11 pm");
    expect(r.planId).toBeTruthy();
    const p = await plan(req, r.planId as string);
    expect(p.steps.map((s) => s.kind)).toEqual(["event"]);
    await req(`/plans/${r.planId}/approve`, { method: "POST", body: {} });
    const c = await chat(req, "Cobra mis citas de hoy");
    expect(c.text).toMatch(/1 cobro CoDi, \$550/);
    const cp = await plan(req, c.planId as string);
    expect(cp.steps).toHaveLength(1);
    expect(cp.steps[0]?.kind).toBe("charge");
    expect(cp.steps[0]?.summary).toContain("Fernanda Cruz");
    const done = await json<{ plan: PlanOut }>(
      await req(`/plans/${c.planId}/approve`, { method: "POST", body: {} }),
    );
    expect(done.plan.steps[0]?.result).toMatch(/Esperando al banco/);
  });
});

describe("anticipo: fijo o porcentaje", () => {
  type ProfileOut = {
    profile: { depositMinor: number; depositPercent?: number };
  };
  const body = {
    name: "Mariana Pérez",
    clinic: "Nutrición Pérez",
    priceMinor: 50_000,
    clabe: "002180700012345670",
    holder: "Mariana Pérez Soto",
  };

  it("el alta acepta depositPercent y /me lo devuelve", async () => {
    const server = fresh();
    const req = await signIn(server, "5500000000");
    const put = await req("/signup/draft", {
      method: "PUT",
      body: { ...body, depositMinor: 0, depositPercent: 30 },
    });
    expect(put.status).toBe(200);
    await req("/signup/confirm", { method: "POST" });
    const me = await json<ProfileOut>(await req("/me"));
    expect(me.profile.depositPercent).toBe(30);
    expect(me.profile.depositMinor).toBe(0);
  });

  it("rechaza los dos a la vez y un porcentaje fuera de 0 a 90, con su mensaje", async () => {
    const req = await signIn(fresh(), "5500000000");
    const both = await req("/signup/draft", {
      method: "PUT",
      body: { ...body, depositMinor: 10_000, depositPercent: 30 },
    });
    expect(both.status).toBe(422);
    expect(
      await json<{ error: { code: string; message: string } }>(both),
    ).toEqual({
      error: {
        code: "unprocessable",
        message: "Elige un anticipo fijo o un porcentaje, no los dos.",
      },
    });
    const high = await req("/signup/draft", {
      method: "PUT",
      body: { ...body, depositPercent: 95 },
    });
    expect(high.status).toBe(422);
    expect(
      (await json<{ error: { message: string } }>(high)).error.message,
    ).toBe("El anticipo en porcentaje debe ser un número entero de 0 a 90.");
  });

  it("sin depositPercent en el alta queda en 0", async () => {
    const req = await signIn(fresh(), "5500000000");
    await req("/signup/draft", {
      method: "PUT",
      body: { ...body, depositMinor: 15_000 },
    });
    await req("/signup/confirm", { method: "POST" });
    const me = await json<ProfileOut>(await req("/me"));
    expect(me.profile).toMatchObject({
      depositMinor: 15_000,
      depositPercent: 0,
    });
  });

  it("PATCH cambia de fijo a porcentaje y los cobros nuevos traen el anticipo del total", async () => {
    const server = fresh({ workerMs: 0 });
    const req = await signIn(server);
    // La demo tiene $200 fijo: mandar solo el porcentaje apaga el fijo.
    const ok = await req("/me", {
      method: "PATCH",
      body: { depositPercent: 30 },
    });
    expect(ok.status).toBe(200);
    expect((await json<ProfileOut>(ok)).profile).toMatchObject({
      depositMinor: 0,
      depositPercent: 30,
    });
    await req("/chat/messages", {
      method: "POST",
      body: { text: "Agenda a Fernanda Cruz hoy a las 11 pm" },
    });
    await tick();
    const msgs = await json<{ items: { planId?: string; role: string }[] }>(
      await req("/chat/messages"),
    );
    const planId = msgs.items.find((m) => m.role === "asistente")?.planId;
    expect(planId).toBeTruthy();
    await req(`/plans/${planId}/approve`, { method: "POST", body: {} });
    const list = await json<{
      items: {
        patient: { alias: string };
        depositMinor?: number;
        status: string;
      }[];
    }>(await req("/charges?limit=100"));
    const nueva = list.items.find(
      (c) => c.patient.alias === "Fernanda Cruz" && c.status === "draft",
    );
    // 30 % de $550 = $165.
    expect(nueva?.depositMinor).toBe(16_500);
  });

  it("una línea «Cobrar … | anticipo …» lleva su propio anticipo", async () => {
    const server = fresh({ workerMs: 0 });
    const req = await signIn(server);
    const when = iso(Date.now() + DAY);
    const mk = async (tail: string) =>
      req("/plans", {
        method: "POST",
        body: { steps: [`Cobrar Ana López | 650 | ${when} | Consulta${tail}`] },
      });
    const bad = await mk(" | anticipo mucho");
    expect(bad.status).toBe(422);
    const plan = await json<PlanOut>(await mk(" | anticipo 30%"));
    await req(`/plans/${plan.id}/approve`, { method: "POST", body: {} });
    const list = await json<{
      items: {
        amountMinor: number;
        depositMinor?: number;
        appointmentAt: string;
      }[];
    }>(await req("/charges?limit=100"));
    const c = list.items.find(
      (x) =>
        x.amountMinor === 65_000 &&
        Date.parse(x.appointmentAt) === Date.parse(when),
    );
    // 30 % de $650 = $195.
    expect(c?.depositMinor).toBe(19_500);
  });
});
