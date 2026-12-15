import { describe, expect, it } from "vitest";
import {
  FIRST_CHAT_COPY,
  firstChargeDraft,
  LOGIN_COPY,
  WELCOME_COPY,
} from "./welcome-copy";

describe("copy de la entrada (igual que en el dashboard)", () => {
  it("dice lo mismo, palabra por palabra", () => {
    expect(LOGIN_COPY).toEqual({
      title: "Cobra tus consultas con CoDi.",
      lead: "Tú apruebas cada cobro. El banco confirma cada pago.",
      cta: "Entrar con Google",
      hint: "Tus pacientes solo usan WhatsApp.",
    });
  });
});

describe("copy de Listo (igual que en el dashboard)", () => {
  it("dice lo mismo, palabra por palabra", () => {
    expect(WELCOME_COPY.title("Mariana")).toBe("Listo, Mariana.");
    expect(WELCOME_COPY.primary).toBe("Cobra tu primera consulta");
    expect(WELCOME_COPY.calendar).toBe("Conectar Google Calendar");
    expect(WELCOME_COPY.calendarLine).toBe(
      "Para ver tus citas aquí. Solo cambia algo si tú apruebas.",
    );
    expect(WELCOME_COPY.calendarConnected).toBe("Google Calendar · Conectado");
    expect(WELCOME_COPY.toChat).toBe("Ir al chat");
    expect(FIRST_CHAT_COPY.addPatient).toBe("Agrega a tu primer paciente");
  });

  it("deja escrito el primer cobro con su nombre", () => {
    expect(firstChargeDraft(" Ana López ")).toBe(
      "Cóbrale a Ana López la consulta de hoy",
    );
  });

  it("sin equipo, alma ni guiones largos", () => {
    const all = JSON.stringify(WELCOME_COPY) + JSON.stringify(FIRST_CHAT_COPY);
    expect(all).not.toMatch(/equipo|alma|—/i);
  });
});
