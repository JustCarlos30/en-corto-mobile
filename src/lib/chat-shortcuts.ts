// Atajos arriba del cuadro de texto del chat. Unos escriben el mensaje por ti
// (lo mandas tú: no se envía solo) y otros abren lo que ya existía como
// pestaña. Así lo que antes era «Hoy», «Por aprobar» o «Pacientes» se pide aquí.
export interface ChatShortcut {
  label: string;
  /** Texto que se deja en el cuadro para que ella lo mande. */
  draft?: string;
  /** Pantalla que abre. */
  href?: string;
}

export const CHAT_SHORTCUTS: readonly ChatShortcut[] = [
  { label: "Por aprobar", href: "/planes" },
  { label: "Cobra mis citas de hoy", draft: "Cobra mis citas de hoy" },
  { label: "Agenda de hoy", href: "/agenda" },
  {
    label: "Recuérdale a quien no ha pagado",
    draft: "Recuérdale a quien no ha pagado",
  },
  { label: "Pacientes", href: "/pacientes" },
];
