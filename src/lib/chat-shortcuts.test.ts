import { describe, expect, it } from "vitest";
import { type AccountSignals, UNKNOWN_SIGNALS } from "./account-signals";
import { vocab } from "./business";
import { chatShortcuts, shortcutIds } from "./chat-shortcuts";

const ch = { any: true, approved: true, unpaid: 0, answered: true };

/** Cuenta al día: con clientes y cobros, nada pendiente, calendario conectado. */
const settled: AccountSignals = {
  pending: 0,
  clients: { count: 1, firstName: "Ana" },
  charges: ch,
  today: 0,
  calendar: true,
  bank: "activa",
  clientChannel: "template",
  canCharge: true,
};

const base = {
  signals: settled,
  typing: false,
  dismissed: new Set<string>(),
  vocab: vocab("consultorio"),
};

const labels = (signals: Partial<AccountSignals>, over = {}) =>
  chatShortcuts({ ...base, signals: { ...settled, ...signals }, ...over }).map(
    (c) => c.label,
  );

describe("sugerencias del chat: una máquina de estados", () => {
  it("cargando o con error no dice nada (ni «no tienes clientes»)", () => {
    expect(chatShortcuts({ ...base, signals: UNKNOWN_SIGNALS })).toEqual([]);
    // Sin saber los clientes no se ofrece agregar el primero.
    expect(labels({ clients: null })).not.toContain(
      "Agregar mi primer paciente",
    );
    expect(labels({ clients: null })).toEqual([]);
  });

  it("1 · con algo por aprobar, lo primero es revisarlo (con el número)", () => {
    const l = chatShortcuts({
      ...base,
      signals: { ...settled, pending: 3 },
    });
    expect(l.map((c) => c.label)).toEqual(["Revisar lo pendiente · 3"]);
    expect(l[0]?.primary).toBe(true);
  });

  it("2 · sin clientes: el primero, con la palabra del giro", () => {
    const fresh = {
      clients: { count: 0, firstName: null },
      charges: { any: false, approved: false, unpaid: 0, answered: false },
      calendar: false,
    };
    expect(labels(fresh)).toEqual([
      "Agregar mi primer paciente",
      "Conectar mi calendario",
    ]);
    expect(
      chatShortcuts({
        ...base,
        signals: { ...settled, ...fresh },
        vocab: vocab("clases"),
      })[0]?.label,
    ).toBe("Agregar mi primer alumno");
  });

  it("con un cliente ya registrado nunca ofrece «Agregar mi primer…»", () => {
    for (const charges of [
      null,
      { any: false, approved: false, unpaid: 0, answered: false },
      settled.charges,
    ])
      expect(
        labels({ clients: { count: 1, firstName: "Ana" }, charges }),
      ).not.toContain("Agregar mi primer paciente");
  });

  it("3 · con clientes y sin citas: agenda la primera (deja el borrador)", () => {
    const l = chatShortcuts({
      ...base,
      signals: {
        ...settled,
        charges: { any: false, approved: false, unpaid: 0, answered: false },
      },
    });
    expect(l[0]?.label).toBe("Agenda tu primera cita");
    expect(l[0]?.draft).toBe("Agenda a Ana mañana a las 10");
    expect(l[0]?.href).toBeUndefined();
  });

  it("4 · citas de hoy sin cobro: cobrarlas", () => {
    expect(labels({ today: 2 })).toEqual(["Cobra mis citas de hoy"]);
  });

  it("5 · cobros sin pagar: recordarle a quien falta", () => {
    expect(labels({ charges: { ...ch, unpaid: 1 } })).toEqual([
      "Recuérdale a quien no ha pagado",
    ]);
  });

  it("6 · el calendario va de segundo, nunca primero", () => {
    expect(labels({ calendar: false })).toEqual([
      "Mi agenda de hoy",
      "Conectar mi calendario",
    ]);
    expect(labels({ pending: 1, calendar: false })[0]).toBe(
      "Revisar lo pendiente · 1",
    );
    // Si descartó todo lo demás, no se queda solo.
    expect(
      labels({ calendar: false }, { dismissed: new Set(["agenda"]) }),
    ).toEqual([]);
  });

  it("7 · sin nada más: «Mi agenda de hoy»", () => {
    expect(labels({})).toEqual(["Mi agenda de hoy"]);
  });

  it("varias reglas a la vez: en su orden y hasta 3", () => {
    expect(
      shortcutIds({
        ...settled,
        pending: 2,
        today: 1,
        charges: { ...ch, unpaid: 1 },
        calendar: false,
      }),
    ).toEqual(["aprobar", "cobrar-hoy", "recordar", "conectar"]);
    expect(
      labels({
        pending: 2,
        today: 1,
        charges: { ...ch, unpaid: 1 },
      }),
    ).toHaveLength(3);
  });

  it("ninguna mientras escribe y la descartada no vuelve", () => {
    expect(labels({ pending: 1 }, { typing: true })).toEqual([]);
    const l = chatShortcuts({
      ...base,
      signals: { ...settled, pending: 1, today: 2 },
      dismissed: new Set(["aprobar"]),
    });
    expect(l.map((c) => c.id)).toEqual(["cobrar-hoy"]);
    expect(l[0]?.primary).toBe(true);
  });
});
