// Copy de la entrada, de «Listo» y del primer uso del chat. Es el mismo, palabra por palabra,
// que el del dashboard web: si cambia aquí, cambia allá.

export const LOGIN_COPY = {
  title: "Cobra tus consultas con CoDi.",
  lead: "Tú apruebas cada cobro. El banco confirma cada pago.",
  cta: "Entrar con Google",
  hint: "Tus pacientes solo usan WhatsApp.",
} as const;

export const WELCOME_COPY = {
  title: (first?: string) => (first ? `Listo, ${first}.` : "Listo."),
  primary: "Cobra tu primera consulta",
  calendar: "Conectar Google Calendar",
  calendarLine: "Para ver tus citas aquí. Solo cambia algo si tú apruebas.",
  calendarConnected: "Google Calendar · Conectado",
  toChat: "Ir al chat",
} as const;

export const FIRST_CHAT_COPY = {
  addPatient: "Agrega a tu primer paciente",
} as const;

/** El mensaje que queda escrito en el chat tras agregar a su primer paciente. */
export function firstChargeDraft(name: string): string {
  return `Cóbrale a ${name.trim()} la consulta de hoy`;
}
