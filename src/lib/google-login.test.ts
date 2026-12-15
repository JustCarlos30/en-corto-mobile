import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../api/errors";
import { createMockServer } from "../api/mock/server";
import {
  base64url,
  challengeFor,
  createGoogleLogin,
  exchangeMessage,
  LOGIN_MESSAGES,
  MSG_STALE,
  parseLoginParams,
  parseLoginReturn,
  startUrl,
} from "./google-login";

const sha256 = async (s: string) =>
  new Uint8Array(createHash("sha256").update(s, "ascii").digest());
const CODE = "A".repeat(43);

describe("challenge PKCE", () => {
  it("coincide con el vector del apéndice B de la RFC 7636", async () => {
    expect(
      await challengeFor("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk", sha256),
    ).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  });

  it("base64url no lleva relleno ni + /", () => {
    expect(base64url(new Uint8Array([251, 255, 254, 1]))).toBe("-__-AQ");
    expect(base64url(new Uint8Array(32).fill(255))).toHaveLength(43);
  });

  it("arma la URL de inicio con solo client y challenge, en la raíz", () => {
    expect(startUrl("https://api.test", "abc")).toBe(
      "https://api.test/login/start?client=app&challenge=abc",
    );
  });
});

describe("regreso del navegador", () => {
  it("lee el código", () => {
    expect(parseLoginReturn(`encorto://login?code=${CODE}`)).toEqual({
      kind: "code",
      code: CODE,
    });
  });

  it.each(["no-vinculada", "sin-verificar", "vencido", "error", "limite"])(
    "lee el error %s",
    (error) => {
      expect(parseLoginReturn(`encorto://login?error=${error}`)).toEqual({
        kind: "error",
        error,
      });
    },
  );

  it("un error desconocido se trata como error", () => {
    expect(parseLoginReturn("encorto://login?error=otro")).toEqual({
      kind: "error",
      error: "error",
    });
  });

  it("rechaza otras URLs, códigos mal formados y regreso vacío", () => {
    expect(parseLoginReturn(`encorto://conexion?code=${CODE}`).kind).toBe(
      "invalid",
    );
    expect(parseLoginReturn("encorto://login?code=corto").kind).toBe("invalid");
    expect(parseLoginReturn("encorto://login").kind).toBe("invalid");
    expect(parseLoginParams({}).kind).toBe("invalid");
  });
});

function setup(openAuth: (url: string) => Promise<string | null>, seed = 0) {
  const exchange = vi.fn(async (_code: string, _verifier: string) => {});
  let n = seed;
  const login = createGoogleLogin({
    origin: "https://api.test",
    randomBytes: (len) => new Uint8Array(len).fill(++n),
    sha256,
    openAuth,
    exchange,
  });
  return { login, exchange };
}

describe("entrar con Google", () => {
  it("manda el verificador cuyo hash es el challenge de la URL", async () => {
    let url = "";
    const { login, exchange } = setup(async (u) => {
      url = u;
      return `encorto://login?code=${CODE}`;
    });
    expect(await login.start()).toEqual({ kind: "ok" });
    const [code, verifier] = exchange.mock.calls[0] as [string, string];
    expect(code).toBe(CODE);
    expect(verifier).toMatch(/^[A-Za-z0-9._~-]{43,128}$/);
    expect(url).toBe(
      startUrl("https://api.test", await challengeFor(verifier, sha256)),
    );
  });

  it("cada intento usa un verificador nuevo", async () => {
    const { login, exchange } = setup(
      async () => `encorto://login?code=${CODE}`,
    );
    await login.start();
    const { login: l2, exchange: e2 } = setup(
      async () => `encorto://login?code=${"B".repeat(43)}`,
      10,
    );
    await l2.start();
    expect(exchange.mock.calls[0]?.[1]).not.toBe(e2.mock.calls[0]?.[1]);
  });

  it.each([
    ["no-vinculada"],
    ["sin-verificar"],
    ["vencido"],
    ["error"],
    ["limite"],
  ] as const)("el error %s da su mensaje y no canjea", async (error) => {
    const { login, exchange } = setup(
      async () => `encorto://login?error=${error}`,
    );
    expect(await login.start()).toEqual({
      kind: "failed",
      message: LOGIN_MESSAGES[error],
    });
    expect(exchange).not.toHaveBeenCalled();
  });

  it("cerrar el navegador es una cancelación tranquila", async () => {
    const { login, exchange } = setup(async () => null);
    expect(await login.start()).toEqual({ kind: "cancelled" });
    expect(exchange).not.toHaveBeenCalled();
  });

  it("canjea una sola vez aunque el regreso llegue por dos vías", async () => {
    let release: (u: string) => void = () => {};
    const { login, exchange } = setup(() => new Promise((r) => (release = r)));
    const started = login.start();
    await Promise.resolve();
    await Promise.resolve();
    // Llega primero el enlace (Android) y luego el navegador devuelve lo mismo.
    const late = await login.handleReturn({ kind: "code", code: CODE });
    release(`encorto://login?code=${CODE}`);
    expect(late).toEqual({ kind: "ok" });
    expect(await started).toEqual({ kind: "ignored" });
    expect(await login.handleReturn({ kind: "code", code: CODE })).toEqual({
      kind: "ignored",
    });
    expect(exchange).toHaveBeenCalledTimes(1);
  });

  it("enlace tardío tras cerrar el navegador: aún se puede canjear", async () => {
    const { login, exchange } = setup(async () => null);
    await login.start();
    expect(await login.handleReturn({ kind: "code", code: CODE })).toEqual({
      kind: "ok",
    });
    expect(exchange).toHaveBeenCalledTimes(1);
  });

  it("enlace en arranque en frío (sin intento): pide empezar de nuevo", async () => {
    const { login, exchange } = setup(async () => null);
    expect(await login.handleReturn({ kind: "code", code: CODE })).toEqual({
      kind: "failed",
      message: MSG_STALE,
    });
    expect(exchange).not.toHaveBeenCalled();
  });

  it("un fallo al canjear da mensaje por estado", async () => {
    const { login, exchange } = setup(
      async () => `encorto://login?code=${CODE}`,
    );
    exchange.mockRejectedValueOnce(new ApiError("unauthorized", "x", 401));
    expect(await login.start()).toEqual({
      kind: "failed",
      message: exchangeMessage(new ApiError("unauthorized", "x", 401)),
    });
    expect(exchangeMessage(new ApiError("unauthorized", "x", 401))).toContain(
      "venció",
    );
    expect(
      exchangeMessage(new ApiError("rate_limited", "x", 429, 12)),
    ).toContain("12 s");
    expect(
      exchangeMessage(new ApiError("not_implemented", "x", 501)),
    ).toContain("aún no está listo");
    expect(exchangeMessage(new ApiError("network", "x", 0))).toBeTruthy();
  });
});

describe("mock de Entrar con Google", () => {
  const BASE = "https://api.test/v1";
  const exchange = (
    server: ReturnType<typeof createMockServer>,
    code: string,
  ) =>
    server.fetch(
      new Request(`${BASE}/auth/google/exchange`, {
        method: "POST",
        body: JSON.stringify({ code, verifier: "V".repeat(43) }),
      }),
    );
  const fresh = () =>
    createMockServer({ baseUrl: BASE, latency: 0, timeScale: 0 });

  it("da alcance operator o signup y el código sirve una vez", async () => {
    const server = fresh();
    for (const [kind, scope] of [
      ["operator", "operator"],
      ["signup", "signup"],
    ] as const) {
      const url = server.googleReturn(kind);
      const r = parseLoginReturn(url);
      if (r.kind !== "code") throw new Error("sin código");
      const res = await exchange(server, r.code);
      expect(((await res.json()) as { scope: string }).scope).toBe(scope);
      expect((await exchange(server, r.code)).status).toBe(401);
    }
  });

  it("sin verificador es 400 y el OTP responde 410", async () => {
    const server = fresh();
    const bad = await server.fetch(
      new Request(`${BASE}/auth/google/exchange`, {
        method: "POST",
        body: JSON.stringify({ code: server.googleCode() }),
      }),
    );
    expect(bad.status).toBe(400);
    const otp = await server.fetch(
      new Request(`${BASE}/auth/otp`, { method: "POST", body: "{}" }),
    );
    expect(otp.status).toBe(410);
  });

  it("devuelve los errores como encorto://login?error=", () => {
    expect(fresh().googleReturn("limite")).toBe("encorto://login?error=limite");
  });
});
