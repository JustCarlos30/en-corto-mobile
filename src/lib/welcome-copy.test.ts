import { describe, expect, it } from "vitest";
import {
  FIRST_CHAT_COPY,
  firstChargeDraft,
  LOGIN_COPY,
  showAgendaReminder,
  TOOLS_COPY,
  toolsFooter,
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
    expect(WELCOME_COPY.toChat).toBe("Ir al chat");
    expect(WELCOME_COPY.reminder).toEqual({
      before: "Tu agenda la conectas cuando quieras en ",
      link: "Conectores",
      after: ".",
    });
    expect(FIRST_CHAT_COPY.addPatient).toBe("Agrega a tu primer paciente");
  });

  it("sin bloque de Google Calendar (se ofreció en el paso anterior)", () => {
    expect(JSON.stringify(WELCOME_COPY)).not.toMatch(/Google Calendar/);
  });

  it("recuerda la agenda solo si no la conectó", () => {
    expect(showAgendaReminder(false)).toBe(true);
    expect(showAgendaReminder(true)).toBe(false);
    const { before, link, after } = WELCOME_COPY.reminder;
    expect(before + link + after).toBe(
      "Tu agenda la conectas cuando quieras en Conectores.",
    );
  });

  it("deja escrito el primer cobro con su nombre", () => {
    expect(firstChargeDraft(" Ana López ")).toBe(
      "Cóbrale a Ana López la consulta de hoy",
    );
  });

  it("sin equipo, alma ni guiones largos", () => {
    const all =
      JSON.stringify(WELCOME_COPY) +
      JSON.stringify(TOOLS_COPY) +
      JSON.stringify(FIRST_CHAT_COPY);
    expect(all).not.toMatch(/equipo|alma|—/i);
  });
});

describe("copy de «Conecta tus herramientas» (igual que en el dashboard)", () => {
  it("dice lo mismo, palabra por palabra", () => {
    expect(TOOLS_COPY).toEqual({
      title: "Conecta tus herramientas",
      lead: "Opcional. Puedes hacerlo después en Conectores.",
      section: "Agenda",
      google: "Google Calendar",
      googleHelp: "Ve tus citas aquí. Solo cambia algo si tú apruebas.",
      connect: "Conectar",
      connected: "Conectado",
      outlook: "Outlook Calendar",
      soon: "Pronto",
      outlookA11y: "Outlook Calendar, pronto",
      later: "Lo hago después",
      next: "Continuar",
    });
  });

  it("sin nada conectado: «Lo hago después», secundario", () => {
    expect(toolsFooter(false)).toEqual({
      label: "Lo hago después",
      kind: "secondary",
    });
  });

  it("con Google Calendar conectado: «Continuar», lima", () => {
    expect(toolsFooter(true)).toEqual({ label: "Continuar", kind: "primary" });
  });

  it("sin «N de 5»: la cuenta ya está activa", () => {
    expect(JSON.stringify(TOOLS_COPY)).not.toMatch(/\d de 5/);
  });
});
