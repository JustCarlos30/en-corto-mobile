import { describe, expect, it } from "vitest";
import {
  addDays,
  dailyConfirmed,
  inPeriod,
  periodStart,
  progressText,
  summarize,
} from "./finance";
import { charge, payment, TODAY } from "./fixtures.test-util";

describe("finanzas", () => {
  it("periodos en días de México", () => {
    expect(periodStart("hoy", TODAY)).toBe(TODAY);
    expect(periodStart("semana", TODAY)).toBe("2026-12-09");
    expect(periodStart("mes", TODAY)).toBe("2026-12-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(inPeriod("2026-12-16", "mes", TODAY)).toBe(false);
  });

  it("lo confirmado es solo lo que el banco confirmó, por fecha de confirmación", () => {
    const pays = [
      payment("a", "2026-12-15T17:00:00Z"),
      // 23:30 del 14 en CDMX (05:30 UTC del 15): cuenta para ayer.
      payment("b", "2026-12-15T05:30:00Z"),
      payment("c", "2026-11-30T18:00:00Z"),
    ];
    expect(summarize(pays, [], "hoy", TODAY).confirmedMinor).toBe(55_000);
    expect(summarize(pays, [], "semana", TODAY).confirmedCount).toBe(2);
    expect(summarize(pays, [], "mes", TODAY).confirmedMinor).toBe(110_000);
  });

  it("separa pagados, por caer y perdidos; borradores y cancelados no cuentan", () => {
    const chs = [
      charge("1", { status: "verified" }),
      charge("2", { status: "pending" }),
      charge("3", { status: "unknown" }),
      charge("4", { status: "expired" }),
      charge("5", { status: "draft" }),
      charge("6", { status: "cancelled" }),
    ];
    const s = summarize([], chs, "hoy", TODAY);
    expect(s.charges).toBe(4);
    expect(s.paidCount).toBe(1);
    expect(s.waitingCount).toBe(2);
    expect(s.waitingMinor).toBe(110_000);
    expect(s.lostCount).toBe(1);
    expect(progressText(s)).toBe("Van 1 de 4");
  });

  it("sin cobros dice «Sin cobros todavía», no ceros", () => {
    expect(progressText(summarize([], [], "mes", TODAY))).toBe(
      "Sin cobros todavía",
    );
  });

  it("las barras son los últimos 7 días, el último es hoy, con su letra", () => {
    const bars = dailyConfirmed(
      [
        payment("a", "2026-12-15T17:00:00Z"),
        payment("b", "2026-12-15T18:00:00Z"),
        payment("c", "2026-12-10T18:00:00Z", 20_000),
        payment("old", "2026-12-01T18:00:00Z"),
      ],
      TODAY,
    );
    expect(bars).toHaveLength(7);
    expect(bars[6]).toEqual({ day: TODAY, label: "M", minor: 110_000 });
    expect(bars[1]?.day).toBe("2026-12-10");
    expect(bars[1]?.minor).toBe(20_000);
    expect(bars.reduce((n, b) => n + b.minor, 0)).toBe(130_000);
  });
});
