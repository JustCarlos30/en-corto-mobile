import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../api/errors";
import {
  createMockServer,
  DEMO_EMAIL,
  DEMO_PASSWORD,
} from "../api/mock/server";
import type { TokenPair } from "../api/types";
import {
  createPasswordLogin,
  loadAuthMethods,
  PASSWORD_MESSAGES,
  passwordErrorMessage,
} from "./password-login";

const pair = (scope: TokenPair["scope"]) =>
  ({
    accessToken: "a",
    accessExpiresAt: "2030-01-01T00:00:00Z",
    refreshToken: "r",
    refreshExpiresAt: "2030-01-01T00:00:00Z",
    scope,
  }) as TokenPair;

describe("formas de entrar", () => {
  it("muestra el correo solo si el servidor dice password: true", async () => {
    expect(
      await loadAuthMethods(async () => ({ google: true, password: true })),
    ).toEqual({ google: true, password: true });
    expect(
      await loadAuthMethods(async () => ({ google: true, password: false })),
    ).toEqual({ google: true, password: false });
  });

  it("si falla la petición o el servidor es viejo, no hay correo", async () => {
    const down = async () => {
      throw new ApiError("network", "sin red", 0);
    };
    expect(await loadAuthMethods(down)).toEqual({
      google: true,
      password: false,
    });
    const old = async () => {
      throw new ApiError("not_found", "no", 404);
    };
    expect((await loadAuthMethods(old)).password).toBe(false);
    expect((await loadAuthMethods(async () => undefined)).password).toBe(false);
    expect(
      (await loadAuthMethods(async () => ({ password: "yes" }))).password,
    ).toBe(false);
  });
});

describe("mensajes de error", () => {
  it("401 → credenciales; 429 → límite; lo demás → conexión", () => {
    expect(passwordErrorMessage(new ApiError("unauthorized", "x", 401))).toBe(
      "Correo o contraseña incorrectos.",
    );
    expect(passwordErrorMessage(new ApiError("rate_limited", "x", 429))).toBe(
      "Demasiados intentos. Espera un momento.",
    );
    expect(passwordErrorMessage(new ApiError("network", "x", 0))).toBe(
      "No se pudo entrar. Revisa tu conexión.",
    );
    expect(passwordErrorMessage(new ApiError("not_found", "x", 404))).toBe(
      PASSWORD_MESSAGES.other,
    );
    expect(passwordErrorMessage(new Error("boom"))).toBe(
      PASSWORD_MESSAGES.other,
    );
  });
});

describe("entrar con correo", () => {
  it.each(["operator", "signup"] as const)(
    "guarda los tokens y devuelve el alcance %s",
    async (scope) => {
      const post = vi.fn(async () => pair(scope));
      const accept = vi.fn(async () => {});
      const login = createPasswordLogin({
        post,
        accept,
        deviceLabel: () => "Pixel",
      });
      expect(await login.signIn("  a@b.test ", "secreto")).toEqual({
        kind: "ok",
        scope,
      });
      expect(post).toHaveBeenCalledWith({
        email: "a@b.test",
        password: "secreto",
        deviceLabel: "Pixel",
      });
      expect(accept).toHaveBeenCalledWith(pair(scope));
    },
  );

  it("sin etiqueta de dispositivo no la manda", async () => {
    const post = vi.fn(async () => pair("operator"));
    const login = createPasswordLogin({
      post,
      accept: async () => {},
      deviceLabel: () => "",
    });
    await login.signIn("a@b.test", "x");
    expect(post).toHaveBeenCalledWith({ email: "a@b.test", password: "x" });
  });

  it("campos vacíos no llaman a la API", async () => {
    const post = vi.fn();
    const login = createPasswordLogin({
      post,
      accept: async () => {},
      deviceLabel: () => "",
    });
    expect(await login.signIn("", "x")).toEqual({
      kind: "failed",
      message: PASSWORD_MESSAGES.incomplete,
    });
    expect((await login.signIn("a@b.test", "")).kind).toBe("failed");
    expect(post).not.toHaveBeenCalled();
  });

  it("un fallo no guarda nada y explica por qué", async () => {
    const accept = vi.fn();
    const login = createPasswordLogin({
      post: async () => {
        throw new ApiError("unauthorized", "x", 401);
      },
      accept,
      deviceLabel: () => "",
    });
    expect(await login.signIn("a@b.test", "mal")).toEqual({
      kind: "failed",
      message: PASSWORD_MESSAGES.invalid,
    });
    expect(accept).not.toHaveBeenCalled();
  });
});

describe("la API simulada", () => {
  const BASE = "https://api.test/v1";
  const server = createMockServer({ baseUrl: BASE, latency: 0, timeScale: 0 });
  const post = (body: unknown) =>
    server.fetch(
      new Request(`${BASE}/auth/password`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    );

  it("ofrece Google y correo", async () => {
    const r = await server.fetch(new Request(`${BASE}/auth/methods`));
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ google: true, password: true });
  });

  it("acepta la credencial de demostración con un par de tokens", async () => {
    const r = await post({ email: DEMO_EMAIL, password: DEMO_PASSWORD });
    expect(r.status).toBe(200);
    expect(((await r.json()) as TokenPair).scope).toBe("operator");
  });

  it("una contraseña incorrecta es 401", async () => {
    expect((await post({ email: DEMO_EMAIL, password: "nope" })).status).toBe(
      401,
    );
    expect(
      (await post({ email: "otro@example.com", password: DEMO_PASSWORD }))
        .status,
    ).toBe(401);
  });
});
