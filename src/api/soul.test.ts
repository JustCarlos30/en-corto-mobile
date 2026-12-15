import createClient from "openapi-fetch";
import { describe, expect, it } from "vitest";
import { call } from "./errors";
import { isSoulUnavailable, type Soul, type SoulPaths } from "./soul";

const BASE = "https://api.test/v1";
const soul: Soul = {
  voice: "formal",
  treatment: "usted",
  introduction: "Hola",
  rules: "A",
  updatedAt: "2026-12-01T10:00:00.000Z",
};

function client(handler: (r: Request) => Response | Promise<Response>) {
  const seen: Request[] = [];
  const api = createClient<SoulPaths>({
    baseUrl: BASE,
    fetch: async (r) => {
      seen.push(r.clone());
      return handler(r);
    },
  });
  return { api, seen };
}
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), {
    status,
    headers: { "content-type": "application/json" },
  });

describe("cliente de /soul", () => {
  it("GET devuelve el alma", async () => {
    const { api, seen } = client(() => json(soul));
    expect(await call(api.GET("/soul"))).toEqual(soul);
    expect(seen[0]?.method).toBe("GET");
    expect(seen[0]?.url).toBe(`${BASE}/soul`);
  });

  it("PUT manda el cuerpo completo", async () => {
    const { api, seen } = client(() => json(soul));
    const { updatedAt: _u, ...input } = soul;
    await call(api.PUT("/soul", { body: input }));
    expect(seen[0]?.method).toBe("PUT");
    expect(await seen[0]?.json()).toEqual(input);
  });

  it("un 400 trae el mensaje del servidor", async () => {
    const { api } = client(() =>
      json(
        { error: { code: "bad_request", message: "Reglas muy largas." } },
        400,
      ),
    );
    await expect(
      call(api.PUT("/soul", { body: { ...soul } })),
    ).rejects.toMatchObject({ status: 400, message: "Reglas muy largas." });
  });

  it("un 404 se reconoce como «aún no disponible»", async () => {
    const { api } = client(() =>
      json({ error: { code: "not_found", message: "No existe." } }, 404),
    );
    const e = await call(api.GET("/soul")).catch((x) => x);
    expect(isSoulUnavailable(e)).toBe(true);
    expect(isSoulUnavailable(new Error("x"))).toBe(false);
  });

  it("sin red no es «no disponible»", async () => {
    const api = createClient<SoulPaths>({
      baseUrl: BASE,
      fetch: async () => {
        throw new TypeError("fail");
      },
    });
    const e = await call(api.GET("/soul")).catch((x) => x);
    expect(isSoulUnavailable(e)).toBe(false);
    expect(e.code).toBe("network");
  });
});
