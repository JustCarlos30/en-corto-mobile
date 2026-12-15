import { describe, expect, it } from "vitest";
import type { AlertItem } from "./alerts";
import { buildFeed, filterFeed } from "./feed";
import { charge, NOW, payment, plan } from "./fixtures.test-util";

const empty = { payments: [], charges: [], plans: [], alerts: [], now: NOW };

describe("feed", () => {
  it("vacío sin datos", () => {
    expect(buildFeed(empty)).toEqual([]);
  });

  it("un pago confirmado es «¡Ya cayó!» y lo trae El Banco", () => {
    const [i] = buildFeed({
      ...empty,
      payments: [payment("a", "2026-12-15T17:00:00Z")],
    });
    expect(i?.title).toBe("¡Ya cayó!");
    expect(i?.agent).toBe("banco");
    expect(i?.text).toBe("Paciente a pagó $550");
    expect(i?.chargeId).toBe("a");
  });

  it("los cobros según su estado; pagado y borrador no se repiten", () => {
    const items = buildFeed({
      ...empty,
      charges: [
        charge("1", { status: "pending", approvedAt: "2026-12-15T15:00:00Z" }),
        charge("2", { status: "expired", expiresAt: "2026-12-15T16:30:00Z" }),
        charge("3", { status: "rejected" }),
        charge("4", { status: "verified" }),
        charge("5", { status: "draft" }),
      ],
    });
    expect(items.map((i) => i.kind).sort()).toEqual([
      "charge-expired",
      "charge-rejected",
      "charge-sent",
    ]);
    expect(items.find((i) => i.kind === "charge-expired")?.at).toBe(
      "2026-12-15T16:30:00Z",
    );
  });

  it("recordatorios hechos y pedidos de cambio vigentes", () => {
    const items = buildFeed({
      ...empty,
      plans: [
        plan("r", {
          steps: [
            {
              n: 1,
              kind: "remind",
              summary: "Recordar a *Luis*",
              state: "done",
            },
            {
              n: 2,
              kind: "remind",
              summary: "Recordar a Ana",
              state: "skipped",
            },
          ],
        }),
        plan("m", {
          status: "pending",
          source: "patient",
          expiresAt: "2026-12-15T19:00:00Z",
          steps: [
            {
              n: 1,
              kind: "move",
              summary: "Mover a Ana al jueves",
              state: "pending",
            },
          ],
        }),
        plan("vencido", {
          status: "pending",
          source: "patient",
          expiresAt: "2026-12-15T17:00:00Z",
        }),
      ],
    });
    expect(items.map((i) => i.id).sort()).toEqual(["move-m", "remind-r-1"]);
    expect(items.find((i) => i.kind === "reminder")?.text).toBe(
      "Recordar a Luis",
    );
    expect(items.find((i) => i.kind === "move-request")?.agent).toBe("agenda");
  });

  it("avisos de la sesión con el nombre del paciente si se conoce", () => {
    const alert: AlertItem = {
      id: "e1",
      kind: "attendance_confirmed",
      chargeId: "1",
      at: "2026-12-15T17:30:00Z",
      seen: false,
    };
    const [i] = buildFeed({
      ...empty,
      charges: [charge("1", { status: "verified" })],
      alerts: [alert],
    });
    expect(i?.title).toBe("Confirmó que viene");
    expect(i?.text).toMatch(/^Paciente 1 · /);
    expect(i?.unseen).toBe(true);
  });

  it("lo más reciente primero y filtros", () => {
    const items = buildFeed({
      ...empty,
      payments: [
        payment("a", "2026-12-15T10:00:00Z"),
        payment("b", "2026-12-15T17:00:00Z"),
      ],
      charges: [
        charge("c", { status: "expired", expiresAt: "2026-12-15T12:00:00Z" }),
      ],
    });
    expect(items.map((i) => i.id)).toEqual(["paid-b", "charge-c", "paid-a"]);
    expect(filterFeed(items, "pagos")).toHaveLength(2);
    expect(filterFeed(items, "cobros").map((i) => i.id)).toEqual(["charge-c"]);
    expect(filterFeed(items, "pacientes")).toEqual([]);
    expect(filterFeed(items, "todo")).toHaveLength(3);
  });
});
