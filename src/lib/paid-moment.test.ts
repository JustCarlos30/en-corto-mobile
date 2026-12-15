import { describe, expect, it } from "vitest";
import { createPaidMoments, isFresh } from "./paid-moment";

const ev = (chargeId: string) => ({
  chargeId,
  source: "event" as const,
  alias: "Luis",
  amountMinor: 55_000,
});

describe("createPaidMoments", () => {
  it("muestra uno a la vez y sigue con el siguiente al cerrar", () => {
    const m = createPaidMoments();
    expect(m.show(ev("a"))).toBe(true);
    expect(m.show(ev("b"))).toBe(true);
    expect(m.get()?.chargeId).toBe("a");
    expect(m.waiting()).toBe(1);
    m.dismiss();
    expect(m.get()?.chargeId).toBe("b");
    m.dismiss();
    expect(m.get()).toBeNull();
  });

  it("el mismo cobro no se muestra dos veces (evento y push)", () => {
    const m = createPaidMoments();
    expect(m.show(ev("a"))).toBe(true);
    m.dismiss();
    expect(m.show({ chargeId: "a", source: "push" })).toBe(false);
    expect(m.get()).toBeNull();
    expect(m.has("a")).toBe(true);
  });

  it("avisa a quien escucha en cada cambio", () => {
    const m = createPaidMoments();
    let n = 0;
    const off = m.subscribe(() => n++);
    m.show(ev("a"));
    m.dismiss();
    expect(n).toBe(2);
    off();
    m.show(ev("b"));
    expect(n).toBe(2);
  });

  it("clear vacía la cola", () => {
    const m = createPaidMoments();
    m.show(ev("a"));
    m.show(ev("b"));
    m.clear();
    expect(m.get()).toBeNull();
    expect(m.waiting()).toBe(0);
  });

  it("recuerda solo los últimos N cobros", () => {
    const m = createPaidMoments({ remember: 2 });
    m.show(ev("a"));
    m.show(ev("b"));
    m.show(ev("c"));
    expect(m.has("a")).toBe(false);
    expect(m.has("c")).toBe(true);
  });
});

describe("isFresh", () => {
  const now = Date.parse("2026-12-14T18:00:00Z");
  it("reciente sí, viejo no", () => {
    expect(isFresh("2026-12-14T17:55:00Z", now)).toBe(true);
    expect(isFresh("2026-12-14T17:40:00Z", now)).toBe(false);
  });
  it("sin fecha o con fecha rara se muestra", () => {
    expect(isFresh(undefined, now)).toBe(true);
    expect(isFresh("no es fecha", now)).toBe(true);
  });
});
