import { describe, expect, it } from "vitest";
import { ApiError } from "../api/errors";
import {
  COMPLETE_MS,
  canComplete,
  connectErrorMessage,
  createBindingStore,
  MSG,
  outcomeForReturn,
  parseConnectReturn,
} from "./connect";

const S = "A".repeat(43);
const T = `${"b-_".repeat(14)}c`;

describe("parseConnectReturn", () => {
  it("autorizado trae state y ticket", () => {
    expect(
      parseConnectReturn(
        `encorto://conexion?conexion=autorizado&proveedor=google-calendar&state=${S}&ticket=${T}`,
      ),
    ).toEqual({
      result: "autorizado",
      provider: "google-calendar",
      state: S,
      ticket: T,
    });
  });

  it("cancelado y vencido no llevan nada más", () => {
    expect(
      parseConnectReturn(
        "encorto://conexion?conexion=cancelado&proveedor=google-calendar",
      ),
    ).toEqual({ result: "cancelado", provider: "google-calendar" });
    expect(
      parseConnectReturn(
        "encorto://conexion?conexion=vencido&proveedor=google-calendar",
      ),
    ).toEqual({ result: "vencido", provider: "google-calendar" });
  });

  it("autorizado sin state o con ticket raro es inválido", () => {
    expect(
      parseConnectReturn(
        "encorto://conexion?conexion=autorizado&proveedor=google-calendar",
      ),
    ).toEqual({ result: "invalido" });
    expect(
      parseConnectReturn(
        `encorto://conexion?conexion=autorizado&proveedor=g&state=${S}&ticket=corto`,
      ),
    ).toEqual({ result: "invalido" });
  });

  it("solo vale la vuelta fija", () => {
    expect(
      parseConnectReturn("https://evil.example/?conexion=autorizado"),
    ).toEqual({ result: "invalido" });
    expect(parseConnectReturn("encorto://otra?conexion=cancelado")).toEqual({
      result: "invalido",
    });
    expect(parseConnectReturn("encorto://conexion")).toEqual({
      result: "invalido",
    });
    expect(
      parseConnectReturn("encorto://conexion?conexion=raro&proveedor=x"),
    ).toEqual({ result: "invalido" });
    expect(parseConnectReturn("encorto://conexion?conexion=%E0%A4%A")).toEqual({
      result: "invalido",
    });
  });
});

describe("binding en memoria", () => {
  it("se entrega una sola vez", () => {
    const store = createBindingStore();
    store.set("google-calendar", { binding: S, expiresAt: "x" });
    expect(store.has("google-calendar")).toBe(true);
    expect(store.take("google-calendar")?.binding).toBe(S);
    expect(store.take("google-calendar")).toBeNull();
  });
});

describe("vigencia", () => {
  const now = Date.parse("2026-12-14T16:00:00Z");
  const b = { binding: S, expiresAt: new Date(now + 5 * 60_000).toISOString() };
  it("complete vale 5 min desde la vuelta", () => {
    expect(canComplete(b, now, now + 1000)).toBe(true);
    expect(canComplete(b, now, now + COMPLETE_MS + 1)).toBe(false);
  });
});

describe("mensajes", () => {
  it("cada vuelta que no completa tiene su mensaje", () => {
    expect(
      outcomeForReturn({ result: "cancelado", provider: "g" })?.message,
    ).toBe(MSG.cancelled);
    expect(outcomeForReturn({ result: "vencido", provider: "g" })?.kind).toBe(
      "expired",
    );
    expect(outcomeForReturn({ result: "invalido" })?.kind).toBe("failed");
    expect(
      outcomeForReturn({
        result: "autorizado",
        provider: "g",
        state: S,
        ticket: S,
      }),
    ).toBeNull();
  });

  it.each([
    ["complete", 400, /incompleta/],
    ["complete", 401, /sesión terminó/],
    ["complete", 404, /no existe/],
    ["complete", 409, /ya está conectado/],
    ["complete", 422, /venció/],
    ["complete", 501, /todavía no tiene/],
    ["complete", 503, /Google no confirmó/],
    ["connect", 400, /No pude empezar/],
    ["connect", 503, /No disponible por ahora/],
  ] as const)("%s %i", (phase, status, re) => {
    const e = new ApiError("unavailable", "x", status);
    expect(connectErrorMessage(phase, e)).toMatch(re);
  });

  it("sin red y errores raros", () => {
    expect(
      connectErrorMessage("connect", new ApiError("network", "x", 0)),
    ).toMatch(/Sin conexión/);
    expect(connectErrorMessage("connect", new Error("x"))).toMatch(/salió mal/);
  });
});
