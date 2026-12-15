import { describe, expect, it } from "vitest";
import type { Charge } from "../api/types";
import {
  dayLabel,
  daySummary,
  dayTitle,
  shiftDay,
  summaryText,
} from "./agenda";

function charge(status: Charge["status"], amountMinor = 55_000): Charge {
  return {
    id: `c-${status}-${amountMinor}`,
    patient: { id: null, alias: "Ana", phoneLast4: "0101" },
    amountMinor,
    concept: "Consulta",
    appointmentAt: "2026-12-14T16:00:00.000Z",
    status,
    attendance: "scheduled",
    createdAt: "2026-12-14T12:00:00.000Z",
  };
}

describe("daySummary", () => {
  it("solo cuenta como pagado lo verificado y no cuenta lo cancelado", () => {
    const s = daySummary([
      charge("verified"),
      charge("verified", 60_000),
      charge("pending"),
      charge("unknown"),
      charge("cancelled"),
    ]);
    expect(s).toEqual({ paid: 2, total: 4, confirmedMinor: 115_000 });
  });

  it("día vacío", () => {
    expect(daySummary([])).toEqual({ paid: 0, total: 0, confirmedMinor: 0 });
  });
});

describe("shiftDay", () => {
  it("cruza mes y año", () => {
    expect(shiftDay("2026-12-31", 1)).toBe("2027-01-01");
    expect(shiftDay("2027-01-01", -1)).toBe("2026-12-31");
    expect(shiftDay("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("deja igual lo que no es un día", () => {
    expect(shiftDay("mañana", 1)).toBe("mañana");
  });
});

describe("dayTitle y dayLabel", () => {
  const today = "2026-12-14";
  it("Hoy, Ayer, Mañana", () => {
    expect(dayTitle("2026-12-14", today)).toBe("Hoy");
    expect(dayTitle("2026-12-13", today)).toBe("Ayer");
    expect(dayTitle("2026-12-15", today)).toBe("Mañana");
  });

  it("otro día: el día de la semana", () => {
    expect(dayTitle("2026-12-17", today)).toBe("Jueves");
  });

  it("etiqueta con día y mes", () => {
    expect(dayLabel("2026-12-14")).toBe("lunes 14 dic");
  });
});

describe("summaryText", () => {
  it("día sin cobros: estado vacío, no «Van 0 de 0»", () => {
    const t = summaryText({ paid: 0, total: 0, confirmedMinor: 0 }, "$0");
    expect(t.big).toBe("Sin cobros todavía");
    expect(t.money).toBeNull();
    expect(`${t.big}${t.note}${t.label}`).not.toMatch(/Van 0 de 0|\$0/);
  });

  it("con cobros: Van X de Y y lo confirmado", () => {
    const t = summaryText({ paid: 0, total: 3, confirmedMinor: 0 }, "$0");
    expect(t.big).toBe("Van 0 de 3");
    expect(t.money).toBe("$0 confirmado");
  });
});
