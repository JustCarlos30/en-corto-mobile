// Copy de la entrada, de «Conecta tus herramientas», de «Listo» y del primer uso del chat. Es el mismo, palabra por palabra,
// que el del dashboard web: si cambia aquí, cambia allá.

export const LOGIN_COPY = {
  title: "Cobra tus consultas con CoDi.",
  lead: "Tú apruebas cada cobro. El banco confirma cada pago.",
  cta: "Entrar con Google",
  hint: "Tus pacientes solo usan WhatsApp.",
} as const;

/** «Conecta tus herramientas»: opcional, justo después de activar la cuenta. */
export const TOOLS_COPY = {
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
} as const;

/** El botón de abajo: «Continuar» (lima) si conectó algo; si no, «Lo hago después». */
export function toolsFooter(connected: boolean): {
  label: string;
  kind: "primary" | "secondary";
} {
  return connected
    ? { label: TOOLS_COPY.next, kind: "primary" }
    : { label: TOOLS_COPY.later, kind: "secondary" };
}

export const WELCOME_COPY = {
  title: (first?: string) => (first ? `Listo, ${first}.` : "Listo."),
  primary: "Cobra tu primera consulta",
  toChat: "Ir al chat",
  /** Solo si no conectó su agenda en el paso anterior; «Conectores» es enlace. */
  reminder: {
    before: "Tu agenda la conectas cuando quieras en ",
    link: "Conectores",
    after: ".",
  },
} as const;

/** «Listo» recuerda la agenda solo si no quedó conectada. */
export function showAgendaReminder(connected: boolean): boolean {
  return !connected;
}

export const FIRST_CHAT_COPY = {
  addPatient: "Agrega a tu primer paciente",
} as const;

/** El mensaje que queda escrito en el chat tras agregar a su primer paciente. */
export function firstChargeDraft(name: string): string {
  return `Cóbrale a ${name.trim()} la consulta de hoy`;
}
