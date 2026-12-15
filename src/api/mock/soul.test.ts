// GET/PUT /soul en la API simulada y el trato en el chat de la demo.
import { describe, expect, it } from "vitest";
import type { Soul } from "../soul";
import { createMockServer } from "./server";

const BASE = "https://api.test/v1";
const fresh = () =>
  createMockServer({ baseUrl: BASE, latency: 0, timeScale: 0 });
const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));

async function signIn(server: ReturnType<typeof fresh>, phone: string) {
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
  return (path: string, init: { method?: string; body?: unknown } = {}) =>
    server.fetch(
      new Request(`${BASE}${path}`, {
        method: init.method ?? "GET",
        headers: { authorization: `Bearer ${accessToken}` },
        ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
      }),
    );
}

const body = (over: Record<string, unknown> = {}) => ({
  voice: "formal",
  treatment: "usted",
  introduction: "Consultorio de Nutrición Lozano.",
  rules: "No agendo domingos",
  ...over,
});

describe("alma en la API simulada", () => {
  it("Mariana trae su alma: cercana, tú, presentación y dos reglas", async () => {
    const req = await signIn(fresh(), "5512345678");
    const s = (await (await req("/soul")).json()) as Soul;
    expect(s.voice).toBe("cercana");
    expect(s.treatment).toBe("tu");
    expect(s.introduction).toContain("Nutrición Lozano");
    expect(s.rules.split("\n")).toHaveLength(2);
    expect(s.updatedAt).not.toBeNull();
  });

  it("PUT reemplaza todo y GET lo devuelve", async () => {
    const req = await signIn(fresh(), "5512345678");
    const put = await req("/soul", { method: "PUT", body: body() });
    expect(put.status).toBe(200);
    const saved = (await put.json()) as Soul;
    expect(saved).toMatchObject(body());
    expect(saved.updatedAt).toBeTruthy();
    expect(await (await req("/soul")).json()).toEqual(saved);
  });

  it("400 con el formato de v1 si algo no cuadra", async () => {
    const req = await signIn(fresh(), "5512345678");
    for (const bad of [
      body({ voice: "grosera" }),
      body({ treatment: "vos" }),
      body({ introduction: "x".repeat(161) }),
      body({ rules: "x".repeat(601) }),
    ]) {
      const r = await req("/soul", { method: "PUT", body: bad });
      expect(r.status).toBe(400);
      const e = (await r.json()) as {
        error: { code: string; message: string };
      };
      expect(e.error.code).toBe("bad_request");
      expect(e.error.message).toBeTruthy();
    }
  });

  it("una cuenta nueva empieza con los valores por omisión y updatedAt null", async () => {
    const server = fresh();
    const req = await signIn(server, "5500000000");
    await req("/signup/draft", {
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
    await req("/signup/confirm", { method: "POST" });
    const s = (await (await req("/soul")).json()) as Soul;
    expect(s).toEqual({
      voice: "cercana",
      treatment: "tu",
      introduction: "",
      rules: "",
      updatedAt: null,
    });
  });

  it("el borrador del chat refleja el trato elegido", async () => {
    const req = await signIn(fresh(), "5512345678");
    const ask = async () => {
      await req("/chat/messages", {
        method: "POST",
        body: { text: "Redacta un mensaje para Ana López" },
      });
      await tick();
      const list = (await (await req("/chat/messages")).json()) as {
        items: { text: string; role: string }[];
      };
      return (
        list.items.find((m) => m.role === "asistente") as { text: string }
      ).text;
    };
    expect(await ask()).toMatch(/Te espero|avísame/);
    await req("/soul", {
      method: "PUT",
      body: body({ voice: "cercana", treatment: "usted" }),
    });
    expect(await ask()).toMatch(/La espero|avíseme/);
  });
});
