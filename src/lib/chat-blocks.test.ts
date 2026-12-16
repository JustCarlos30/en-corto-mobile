import { describe, expect, it } from "vitest";
import { chatEvent, chatSpeaker, stepDetail } from "./chat-blocks";

const team = (text: string, extra: object = {}) => ({
  role: "asistente" as const,
  text,
  ...extra,
});

describe("quién firma un mensaje del chat", () => {
  it("sin `agent`: En Corto, y El Banco si es un «¡Ya cayó!»", () => {
    expect(chatSpeaker(team("Hoy tienes 12 citas."))).toBe("en-corto");
    expect(chatSpeaker(team("¡Ya cayó! Ana López pagó $550."))).toBe("banco");
  });

  it("con `agent` del servidor firma ese rol (D38)", () => {
    expect(chatSpeaker(team("Hola.", { agent: "agenda" }))).toBe("agenda");
    expect(chatSpeaker(team("Hola.", { agent: "recordatorio" }))).toBe(
      "recordatorio",
    );
    expect(chatSpeaker(team("Hola.", { agent: "encorto" }))).toBe("en-corto");
  });

  it("un rol que la app no conoce cae en la regla de siempre", () => {
    expect(chatSpeaker(team("Hola.", { agent: "otro" }))).toBe("en-corto");
    expect(chatSpeaker(team("¡Ya cayó! Pagó.", { agent: "otro" }))).toBe(
      "banco",
    );
  });

  it("nunca firma lo que escribe ella", () => {
    expect(
      chatSpeaker({ role: "operadora", text: "Sí", agent: "agenda" }),
    ).toBeNull();
  });
});

describe("hechos del equipo como bloque", () => {
  it("la cita que quedó en el calendario: La Agenda, sin emoji ni su nombre repetido", () => {
    expect(
      chatEvent(
        team(
          "📅 La Agenda: el pago de Ana confirmó su cita del jue 17 de dic, 10:00. Ya está en tu calendario.",
          { agent: "agenda" },
        ),
      ),
    ).toEqual({
      agent: "agenda",
      text: "El pago de Ana confirmó su cita del jue 17 de dic, 10:00. Ya está en tu calendario.",
    });
  });

  it("la cita sin confirmar: El Recordatorio, con su pregunta completa", () => {
    const e = chatEvent(
      team(
        "⏰ *Ana Ruiz* no ha confirmado su cita de hoy a las 17:00.\n¿Liberas el espacio o la dejas así?",
        { agent: "recordatorio" },
      ),
    );
    expect(e?.agent).toBe("recordatorio");
    expect(e?.text).toBe(
      "Ana Ruiz no ha confirmado su cita de hoy a las 17:00.\n¿Liberas el espacio o la dejas así?",
    );
  });

  it("un «¡Ya cayó!» es un bloque de El Banco", () => {
    expect(chatEvent(team("¡Ya cayó! Ana López pagó $550."))).toEqual({
      agent: "banco",
      text: "¡Ya cayó! Ana López pagó $550.",
    });
  });

  it("mensajes viejos sin `agent`: 📅 es de La Agenda y ⏰ de El Recordatorio", () => {
    expect(chatEvent(team("📅 La Agenda: ya está en tu calendario."))).toEqual({
      agent: "agenda",
      text: "Ya está en tu calendario.",
    });
    expect(chatEvent(team("⏰ Ana no ha confirmado."))?.agent).toBe(
      "recordatorio",
    );
  });

  it("la plática sigue siendo burbuja", () => {
    expect(chatEvent(team("Hoy tienes 12 citas."))).toBeNull();
    expect(chatEvent(team("Listo.", { agent: "encorto" }))).toBeNull();
    // Firmado por En Corto aunque empiece con el emoji: manda el servidor.
    expect(
      chatEvent(team("📅 Agendé la cita.", { agent: "encorto" })),
    ).toBeNull();
    expect(chatEvent({ role: "operadora", text: "⏰ recuérdale" })).toBeNull();
  });

  it("una propuesta con su tarjeta no es un bloque de hecho", () => {
    expect(
      chatEvent(team("⏰ Le recuerdo a Ana.", { planId: "p1" })),
    ).toBeNull();
  });
});

describe("el texto de cuando se ejecutó un paso", () => {
  it("va plegado: el estado vigente ya lo dice la etapa", () => {
    expect(
      stepDetail({
        state: "done",
        result:
          "📨 Le mandé a *Ana* su cita para apartarla; te aviso cuando caiga.",
      }),
    ).toEqual({
      text: "Le mandé a Ana su cita para apartarla; te aviso cuando caiga.",
      open: false,
    });
  });

  it("un aviso o un paso que falló se queda a la vista", () => {
    expect(
      stepDetail({ state: "done", result: "⚠️ No le llegó el mensaje." })?.open,
    ).toBe(true);
    expect(
      stepDetail({ state: "failed", result: "pey rechazó el cobro." })?.open,
    ).toBe(true);
  });

  it("sin resultado, o «Programado para…» (ya lo dice la etapa), no hay detalle", () => {
    expect(stepDetail({ state: "pending" })).toBeNull();
    expect(
      stepDetail({ state: "done", result: "Programado para 09:00" }),
    ).toBeNull();
  });
});
