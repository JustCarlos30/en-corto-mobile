import { describe, expect, it } from "vitest";
import type { Patient } from "../api/types";
import {
  calendarConnected,
  chargesInfo,
  clientsInfo,
  known,
  unchargedToday,
} from "./account-signals";
import { charge } from "./fixtures.test-util";

const ana: Patient = {
  id: "0123456789abcdef01234567",
  alias: "Ana López",
  phone: "5500000001",
  consent: true,
  reminders: true,
};
const page = (items: Patient[], nextCursor: string | null = null) => ({
  data: { items, nextCursor },
  error: null,
  loading: false,
});

describe("clientes: de GET /patients a «hay o no hay»", () => {
  it("con un cliente registrado dice que hay (y su primer nombre)", () => {
    expect(clientsInfo(page([ana]))).toEqual({ count: 1, firstName: "Ana" });
  });

  it("una página vacía con cursor también cuenta como «hay»", () => {
    expect(clientsInfo(page([], "x"))?.count).toBe(1);
  });

  it("solo una respuesta leída bien y vacía es «ninguno»", () => {
    expect(clientsInfo(page([]))).toEqual({ count: 0, firstName: null });
  });

  it("cargando o con error no se sabe: nunca «ninguno»", () => {
    expect(
      clientsInfo({ data: undefined, error: null, loading: true }),
    ).toBeNull();
    expect(
      clientsInfo({ data: undefined, error: "Sin conexión", loading: false }),
    ).toBeNull();
    // Un error al recargar no deja pasar la lectura vieja (podía decir 0).
    expect(clientsInfo({ ...page([]), error: "Sin conexión" })).toBeNull();
    expect(known({ data: 1, error: null, loading: true })).toBeNull();
  });

  it("una respuesta con otra forma no se toma como «ninguno»", () => {
    expect(
      clientsInfo({
        data: {} as { items: Patient[]; nextCursor: null },
        error: null,
        loading: false,
      }),
    ).toBeNull();
  });
});

describe("cobros, hoy y calendario", () => {
  it("sin cobros: nada agendado ni cobrado", () => {
    expect(chargesInfo([])).toEqual({
      any: false,
      approved: false,
      unpaid: 0,
      answered: false,
    });
  });

  it("una cita en borrador cuenta como agendada, no como cobrada", () => {
    const i = chargesInfo([charge("a", { status: "draft" })]);
    expect(i.any).toBe(true);
    expect(i.approved).toBe(false);
    expect(i.answered).toBe(false);
  });

  it("ofrecido o pendiente es «sin pagar»; pendiente o pagado, «ya contestó»", () => {
    const i = chargesInfo([
      charge("a", { status: "offered", approvedAt: "2026-12-15T15:00:00Z" }),
      charge("b", { status: "pending" }),
      charge("c", { status: "verified" }),
    ]);
    expect(i).toEqual({ any: true, approved: true, unpaid: 2, answered: true });
    expect(chargesInfo([charge("a", { status: "offered" })]).answered).toBe(
      false,
    );
  });

  it("citas de hoy sin cobro: borradores que no se cancelaron", () => {
    expect(
      unchargedToday([
        charge("a", { status: "draft" }),
        charge("b", { status: "draft", attendance: "cancelled" }),
        charge("c", { status: "pending" }),
      ]),
    ).toBe(1);
  });

  it("calendario: solo Google Calendar activo", () => {
    expect(
      calendarConnected([
        { provider: "google-calendar", name: "Google", state: "invalid" },
      ]),
    ).toBe(false);
    expect(
      calendarConnected([
        { provider: "google-calendar", name: "Google", state: "active" },
      ]),
    ).toBe(true);
  });
});
