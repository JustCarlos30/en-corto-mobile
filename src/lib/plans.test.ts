import { describe, expect, it } from "vitest";
import type { Plan } from "../api/types";
import {
  approvalBody,
  formatCountdown,
  isActionable,
  isWarning,
  messageText,
  pendingSummary,
  plainText,
  planEndedTitle,
  planOrigin,
  planTouchedByCharge,
  remainingMs,
  selectableSteps,
  sortPending,
  stepBadge,
  stepParts,
  toggleStep,
} from "./plans";

const NOW = Date.parse("2026-12-14T18:00:00Z");

function plan(
  states: Plan["steps"][number]["state"][],
  over: Partial<Plan> = {},
): Plan {
  return {
    id: "p1",
    status: "pending",
    source: "assistant",
    createdAt: new Date(NOW - 60_000).toISOString(),
    expiresAt: new Date(NOW + 5 * 60_000).toISOString(),
    steps: states.map((state, i) => ({
      n: i + 1,
      kind: "remind",
      summary: `Paso ${i + 1}`,
      state,
    })),
    ...over,
  };
}

describe("selección de pasos", () => {
  it("solo los pasos pendientes se pueden elegir", () => {
    expect(
      selectableSteps(plan(["pending", "done", "pending", "failed"])),
    ).toEqual([1, 3]);
  });

  it("toggle agrega y quita sin mutar", () => {
    const a = new Set<number>([1]);
    const b = toggleStep(a, 2);
    expect([...b]).toEqual([1, 2]);
    expect([...a]).toEqual([1]);
    expect([...toggleStep(b, 1)]).toEqual([2]);
  });

  it("sin selección no hay nada que aprobar", () => {
    expect(approvalBody(plan(["pending", "pending"]), new Set())).toBeNull();
  });

  it("todos los pendientes elegidos → aprobar todo (sin steps)", () => {
    expect(approvalBody(plan(["pending", "pending"]), new Set([2, 1]))).toEqual(
      {},
    );
    // Un paso ya hecho no cuenta para «todos».
    expect(approvalBody(plan(["done", "pending"]), new Set([2]))).toEqual({});
  });

  it("algunos → solo esos números, ordenados", () => {
    expect(
      approvalBody(plan(["pending", "pending", "pending"]), new Set([3, 1])),
    ).toEqual({
      steps: [1, 3],
    });
  });

  it("ignora números que no se pueden aprobar", () => {
    expect(
      approvalBody(plan(["pending", "done", "pending"]), new Set([2, 3])),
    ).toEqual({
      steps: [3],
    });
    expect(approvalBody(plan(["pending", "done"]), new Set([2]))).toBeNull();
  });
});

describe("vigencia", () => {
  it("cuenta hacia atrás y deja de ser accionable al vencer", () => {
    const p = plan(["pending"]);
    expect(remainingMs(p, NOW)).toBe(300_000);
    expect(isActionable(p, NOW)).toBe(true);
    expect(isActionable(p, NOW + 300_000)).toBe(false);
    expect(isActionable(plan(["pending"], { status: "done" }), NOW)).toBe(
      false,
    );
    expect(isActionable(plan(["done"]), NOW)).toBe(false);
  });

  it("formatea el tiempo restante", () => {
    expect(formatCountdown(299_000)).toBe("4:59");
    expect(formatCountdown(59_500)).toBe("1:00");
    expect(formatCountdown(3_720_000)).toBe("1 h 02 min");
    expect(formatCountdown(0)).toBe("0:00");
  });
});

describe("varios planes pendientes", () => {
  const mk = (id: string, source: Plan["source"], expiresAt: string): Plan => ({
    id,
    status: "pending",
    source,
    createdAt: "2026-12-14T16:00:00.000Z",
    expiresAt,
    steps: [{ n: 1, kind: "move", summary: "x", state: "pending" }],
  });
  const mine = mk("a", "app", "2026-12-14T16:30:00.000Z");
  const early = mk("b", "patient", "2026-12-14T16:40:00.000Z");
  const late = mk("c", "patient", "2026-12-14T17:30:00.000Z");

  it("marca el pedido del paciente aparte", () => {
    expect(planOrigin(early)).toEqual({
      label: "Pedido de un cliente",
      patientRequest: true,
    });
    expect(planOrigin(mine).patientRequest).toBe(false);
    expect(planOrigin({ ...mine, source: "assistant" }).label).toBe(
      "De tu equipo",
    );
  });

  it("ordena: pacientes primero, y el que vence antes", () => {
    expect(sortPending([mine, late, early]).map((p) => p.id)).toEqual([
      "b",
      "c",
      "a",
    ]);
  });

  it("resume uno o varios", () => {
    expect(pendingSummary([mine]).title).toBe(
      "Tu equipo propone algo por aprobar",
    );
    expect(pendingSummary([early]).text).toMatch(/Un paciente pidió/);
    const many = pendingSummary([mine, early, late]);
    expect(many.title).toBe("Tu equipo propone 3 cosas por aprobar");
    expect(many.text).toMatch(/2 son pacientes/);
    expect(pendingSummary([mine, early]).text).toMatch(/Uno es un paciente/);
  });

  it("avisa de resultados con advertencia o fallidos", () => {
    expect(isWarning({ state: "done", result: "Listo." })).toBe(false);
    expect(
      isWarning({
        state: "done",
        result: "⚠️ No le avisé a Ana. Avísale tú del nuevo horario.",
      }),
    ).toBe(true);
    expect(isWarning({ state: "failed", result: "⚠️ No moví la cita: x" })).toBe(
      true,
    );
    expect(isWarning({ state: "failed" })).toBe(true);
  });
});

describe("plainText", () => {
  it("quita la negrita de WhatsApp y deja el resto igual", () => {
    expect(plainText("No le escribí a *Ana López*: ventana cerrada.")).toBe(
      "No le escribí a Ana López: ventana cerrada.",
    );
    expect(plainText("Paso 1: 2 * 3 sin pares")).toBe(
      "Paso 1: 2 * 3 sin pares",
    );
  });
});

describe("etapas visibles", () => {
  it("cobro mandado no es «Hecho» y el recordatorio programado dice la hora", () => {
    expect(stepBadge({ kind: "charge", state: "pending" }).label).toBe(
      "Por aprobar",
    );
    expect(stepBadge({ kind: "chargeNew", state: "done" }).label).toBe(
      "Mandado, esperando al banco",
    );
    expect(
      stepBadge({
        kind: "remind",
        state: "done",
        result: "Programado para 18:00.",
      }).label,
    ).toBe("Programado para 18:00");
    expect(
      stepBadge({ kind: "remind", state: "done", result: "Le escribí a Ana." })
        .label,
    ).toBe("Hecho");
    expect(stepBadge({ kind: "move", state: "failed" }).tone).toBe("bad");
  });

  it("distingue reemplazado de vencido", () => {
    const now = Date.parse("2026-12-14T12:00:00Z");
    expect(
      planEndedTitle(
        { status: "expired", expiresAt: "2026-12-14T12:20:00Z" },
        now,
      ),
    ).toMatch(/Lo reemplazó algo más nuevo/);
    expect(
      planEndedTitle(
        { status: "expired", expiresAt: "2026-12-14T11:30:00Z" },
        now,
      ),
    ).toMatch(/Venció/);
    expect(planEndedTitle({ status: "done", expiresAt: "" }, now)).toBe(
      "Hecho",
    );
  });
});

describe("textos del equipo sin formato de WhatsApp", () => {
  it("quita emojis y asteriscos de un paso", () => {
    expect(plainText("👤 Alta de *Claudia* · 34 8265 7890")).toBe(
      "Alta de Claudia · 34 8265 7890",
    );
    expect(plainText("✅ Claudia guardado (···7890), con permiso.")).toBe(
      "Claudia guardado (···7890), con permiso.",
    );
  });

  it("de un mensaje con propuesta solo deja lo que dijo", () => {
    const text =
      "Te preparo el alta de *Claudia*.\n\n1️⃣ 👤 Alta de *Claudia* · 34 8265 7890\nℹ️ Al confirmar, declaras que acepta mensajes y cobros.\n\n👉 ¿Lo hago? Responde *Sí* o *No* · vence en 10 min";
    expect(messageText(text, true)).toBe("Te preparo el alta de Claudia.");
    expect(messageText("¡Ya cayó! 💸 Ana pagó *$550*", false)).toBe(
      "¡Ya cayó! Ana pagó $550",
    );
  });
});

describe("un paso en dos partes", () => {
  it("separa lo que hace del detalle y quita el formato de WhatsApp", () => {
    expect(stepParts("📅 Agendar *Cita Carla* · mar 15 de dic, 14:00")).toEqual(
      {
        title: "Agendar Cita Carla",
        detail: "mar 15 de dic, 14:00",
      },
    );
    expect(stepParts("Recordar su pago")).toEqual({
      title: "Recordar su pago",
      detail: "",
    });
  });

  it("del mensaje con propuesta quita «Para elegir solo algunos»", () => {
    expect(
      messageText(
        "Propongo agendar a tus 4 clientes.\n\nPara elegir solo algunos: «Aprobar 1,3»",
        true,
      ),
    ).toBe("Propongo agendar a tus 4 clientes.");
  });
});

describe("un pago vuelve a pedir el plan (no publica plan.updated)", () => {
  const withCharge = (chargeId?: string): Plan =>
    plan(["done"], {
      status: "done",
      steps: [
        {
          n: 1,
          kind: "charge",
          summary: "$150.00 a Ana",
          state: "done",
          ...(chargeId
            ? {
                chargeState: {
                  chargeId,
                  status: "waiting" as const,
                  label: "Mandado, esperando al banco",
                },
              }
            : {}),
        },
      ],
    });

  it("payment.verified de un cobro del plan: se recarga", () => {
    expect(planTouchedByCharge(withCharge("c1"), "c1")).toBe(true);
  });

  it("de otro cobro: no se recarga", () => {
    expect(planTouchedByCharge(withCharge("c1"), "c2")).toBe(false);
  });

  it("sin pasos de cobro hechos: no se recarga", () => {
    expect(planTouchedByCharge(plan(["done", "pending"]), "c1")).toBe(false);
  });

  it("evento sin chargeId: se recarga si tiene algún cobro hecho", () => {
    expect(planTouchedByCharge(withCharge(), undefined)).toBe(true);
  });
});
