import { describe, expect, it } from "vitest";
import { runningNow } from "./activity";
import { charge, plan } from "./fixtures.test-util";

describe("ahora mismo", () => {
  it("junta la respuesta en curso, lo por aprobar, lo que espera al banco y lo programado", () => {
    const items = runningNow({
      answering: { text: "Cobra mis citas de hoy", at: "2026-12-15T17:59:00Z" },
      plans: [
        plan("p1", {
          status: "pending",
          steps: [
            {
              n: 1,
              kind: "move",
              summary: "Mover a *Luis* a las 5",
              state: "pending",
            },
          ],
        }),
        plan("p2", {
          steps: [
            {
              n: 1,
              kind: "remind",
              summary: "Recordarle a *Ana* su pago",
              state: "done",
              result: "Programado para 18:00.",
            },
            {
              n: 2,
              kind: "remind",
              summary: "Recordarle a *Eva*",
              state: "done",
              result: "Le escribí a Eva.",
            },
          ],
        }),
      ],
      charges: [
        charge("c1", { status: "pending" }),
        charge("c2", { status: "verified" }),
        charge("c3", { status: "sending" }),
        charge("c4", { status: "pending", attendance: "cancelled" }),
      ],
    });
    expect(items.map((i) => [i.key, i.agent, i.state])).toEqual([
      ["chat", "en-corto", "en-curso"],
      ["charge-c3", "en-corto", "en-curso"],
      ["p1-1", "agenda", "esperando-tu-si"],
      ["charge-c1", "banco", "esperando-al-banco"],
      ["p2-1", "recordatorio", "programado"],
    ]);
    expect(items[2]?.text).toBe("Mover a Luis a las 5");
  });

  it("sin nada en curso, vacío (no se inventa nada)", () => {
    expect(
      runningNow({
        answering: null,
        plans: [plan("p1")],
        charges: [charge("c1", { status: "verified" })],
      }),
    ).toEqual([]);
  });
});
