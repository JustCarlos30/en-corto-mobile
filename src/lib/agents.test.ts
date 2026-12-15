import { describe, expect, it } from "vitest";
import type { PlanStep } from "../api/types";
import {
  AGENTS,
  agentById,
  agentForEvent,
  agentForMissing,
  agentForStep,
  planAgents,
  STEP_AGENT,
} from "./agents";

const KINDS: PlanStep["kind"][] = [
  "charge",
  "chargeNew",
  "move",
  "remind",
  "attendance",
  "patient",
  "remember",
  "event",
  "message",
];

describe("equipo", () => {
  it("son los seis de la landing con los nombres de la landing", () => {
    expect(AGENTS.map((a) => a.name)).toEqual([
      "En Corto",
      "La Agenda",
      "Quién es quién",
      "Memoria",
      "El Banco",
      "El Recordatorio",
    ]);
  });

  it("solo El Banco dice que no es IA, y todos dicen qué no hacen", () => {
    expect(AGENTS.filter((a) => !a.ai).map((a) => a.id)).toEqual(["banco"]);
    for (const a of AGENTS) {
      expect(a.does.length).toBeGreaterThan(10);
      expect(a.never.length).toBeGreaterThan(10);
    }
  });
});

describe("agente de cada paso", () => {
  it("cubre todos los tipos de paso del contrato", () => {
    for (const k of KINDS) expect(STEP_AGENT[k]).toBeDefined();
  });

  it.each([
    ["charge", "En Corto"],
    ["chargeNew", "En Corto"],
    ["move", "La Agenda"],
    ["event", "La Agenda"],
    ["attendance", "La Agenda"],
    ["remind", "El Recordatorio"],
    ["remember", "Memoria"],
    ["patient", "Quién es quién"],
    ["message", "En Corto"],
  ] as const)("%s lo propone %s", (kind, name) => {
    expect(agentForStep({ kind }).name).toBe(name);
  });

  it("un tipo de paso nuevo cae en En Corto", () => {
    expect(
      agentForStep({ kind: "algo" as unknown as PlanStep["kind"] }).id,
    ).toBe("en-corto");
  });

  it("las preguntas de «me falta» son de Quién es quién", () => {
    expect(agentForMissing().id).toBe("quien");
  });
});

describe("agente de cada evento", () => {
  it("solo atribuye lo que es cierto", () => {
    expect(agentForEvent("payment.verified")?.id).toBe("banco");
    expect(agentForEvent("chat.message")?.id).toBe("en-corto");
    expect(agentForEvent("patient.alert")).toBeNull();
    expect(agentForEvent("charge.updated")).toBeNull();
    expect(agentForEvent("bank.updated")).toBeNull();
  });
});

describe("planAgents", () => {
  it("lista sin repetir, con Quién es quién primero si hay dudas", () => {
    const ids = planAgents({
      steps: [{ kind: "remind" }, { kind: "attendance" }, { kind: "move" }],
      missing: [{ query: "Luis" }],
    }).map((a) => a.id);
    expect(ids).toEqual(["quien", "recordatorio", "agenda"]);
  });

  it("existe cada id de la tabla", () => {
    for (const id of Object.values(STEP_AGENT))
      expect(agentById(id).id).toBe(id);
  });
});
