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
