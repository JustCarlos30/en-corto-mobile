import createClient from "openapi-fetch";
import { describe, expect, it, vi } from "vitest";
import { call } from "./errors";
import { createMockServer } from "./mock/server";
import { createSession, type RefreshStorage, type Transport } from "./session";
import type { paths, TokenPair } from "./types";

const BASE = "https://api.test/v1";

function memoryStorage(
  initial: string | null = null,
): RefreshStorage & { value: string | null } {
  const s = {
    value: initial,
    get: async () => s.value,
    set: async (t: string) => {
      s.value = t;
    },
    clear: async () => {
      s.value = null;
    },
  };
  return s;
}

function setup(now = () => Date.now()) {
  const server = createMockServer({
    baseUrl: BASE,
    latency: 0,
    timeScale: 0,
    now,
  });
  const storage = memoryStorage();
  const calls: string[] = [];
  const transport: Transport = (req) => {
    calls.push(`${req.method} ${req.url.slice(BASE.length)}`);
    return server.fetch(req);
  };
  const session = createSession({
    baseUrl: BASE,
    fetch: transport,
    storage,
    now,
  });
  const api = createClient<paths>({ baseUrl: BASE, fetch: session.authFetch });
  return { server, storage, session, api, calls };
}

async function login(s: ReturnType<typeof setup>, phone = "5512345678") {
  const pair = await call(
    s.api.POST("/auth/google/exchange", {
      body: { code: s.server.googleCode(phone), verifier: "V".repeat(43) },
    }),
  );
  await s.session.accept(pair);
  return pair;
}

describe("sesión", () => {
  it("guarda el refresh en el almacenamiento y manda el bearer", async () => {
    const s = setup();
    const pair = await login(s);
    expect(s.storage.value).toBe(pair.refreshToken);
    expect(s.session.getState()).toEqual({
      status: "authenticated",
      scope: "operator",
    });
    const me = await call(s.api.GET("/me"));
    expect(me.phone).toBe("5512345678");
  });

  it("las rutas públicas no llevan bearer ni intentan refresh", async () => {
    const s = setup();
    const res = await call(
      s.api.POST("/auth/google/exchange", {
        body: { code: s.server.googleCode(), verifier: "V".repeat(43) },
      }),
    );
    expect(res.scope).toBe("operator");
    expect(s.calls).toEqual(["POST /auth/google/exchange"]);
  });

  it("rota el par cuando el access está por vencer", async () => {
    let t = Date.now();
    const s = setup(() => t);
    const first = await login(s);
    t += 15 * 60_000; // venció
    await call(s.api.GET("/me"));
    expect(s.calls).toContain("POST /auth/refresh");
    expect(s.storage.value).not.toBe(first.refreshToken);
  });

  it("tras un 401 rota una vez y reintenta la petición", async () => {
    const s = setup();
    await login(s);
    s.server.expireAccessTokens();
    const patients = await call(s.api.GET("/patients"));
    expect(patients.items.length).toBeGreaterThan(0);
    expect(s.calls.filter((c) => c === "POST /auth/refresh")).toHaveLength(1);
  });

  it("varios 401 a la vez comparten un solo refresh", async () => {
    const s = setup();
    await login(s);
    s.server.expireAccessTokens();
    await Promise.all([
      call(s.api.GET("/me")),
      call(s.api.GET("/plans")),
      call(s.api.GET("/memory")),
    ]);
    expect(s.calls.filter((c) => c === "POST /auth/refresh")).toHaveLength(1);
  });

  it("si el refresh ya se usó (posible robo) borra todo y vuelve a login", async () => {
    const s = setup();
    const first = await login(s);
    // Otro dispositivo canjea el refresh antes que nosotros…
    const stolen = await s.server.fetch(
      new Request(`${BASE}/auth/refresh`, {
        method: "POST",
        body: JSON.stringify({ refreshToken: first.refreshToken }),
      }),
    );
    expect(stolen.status).toBe(200);
    const states: string[] = [];
    s.session.subscribe((st) => states.push(st.status));
    // …y nuestro refresh llega reutilizado: el servidor revoca la familia.
    s.server.expireAccessTokens();
    await expect(call(s.api.GET("/me"))).rejects.toMatchObject({ status: 401 });
    expect(s.storage.value).toBeNull();
    expect(s.session.getState()).toEqual({
      status: "anonymous",
      reason: "expired",
    });
    expect(states).toEqual(["anonymous"]);
    // El refresh robado también quedó revocado.
    const again = await s.server.fetch(
      new Request(`${BASE}/auth/refresh`, {
        method: "POST",
        body: JSON.stringify({
          refreshToken: ((await stolen.json()) as TokenPair).refreshToken,
        }),
      }),
    );
    expect(again.status).toBe(401);
  });

  it("sin red durante el refresh no cierra la sesión", async () => {
    const storage = memoryStorage("x".repeat(43));
    const fetch = vi
      .fn<Transport>()
      .mockRejectedValue(new TypeError("Network request failed"));
    const session = createSession({ baseUrl: BASE, fetch, storage });
    await expect(session.restore()).rejects.toThrow();
    expect(storage.value).toBe("x".repeat(43));
  });

  it("restore usa el refresh guardado para saber el alcance", async () => {
    const s = setup();
    const pair = await login(s, "5500000000"); // sin cuenta → signup
    expect(pair.scope).toBe("signup");
    const fresh = createSession({
      baseUrl: BASE,
      fetch: s.server.fetch,
      storage: s.storage,
    });
    expect(await fresh.restore()).toEqual({
      status: "authenticated",
      scope: "signup",
    });
  });

  it("con alcance signup, /me responde signup_required y confirmar promueve a operator", async () => {
    const s = setup();
    await login(s, "5500000000");
    await expect(call(s.api.GET("/me"))).rejects.toMatchObject({
      code: "signup_required",
    });
    await call(
      s.api.PUT("/signup/draft", {
        body: {
          name: "Ana",
          clinic: "Consultorio Ana",
          priceMinor: 50_000,
          clabe: "032180000118359719",
          holder: "Ana Pérez",
        },
      }),
    );
    await call(s.api.POST("/signup/confirm"));
    expect(await s.session.refresh()).toBe(true);
    expect(s.session.getState()).toEqual({
      status: "authenticated",
      scope: "operator",
    });
  });

  it("logout avisa al servidor y borra la sesión", async () => {
    const s = setup();
    await login(s);
    await s.session.logout();
    expect(s.calls).toContain("POST /auth/logout");
    expect(s.storage.value).toBeNull();
    expect(s.session.getState()).toEqual({
      status: "anonymous",
      reason: "logout",
    });
  });
});
