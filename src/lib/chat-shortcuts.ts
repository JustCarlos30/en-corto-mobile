// Sugerencias arriba del cuadro de texto del chat: pocas (de 1 a 3), según
// dónde va la cuenta de verdad (lib/account-signals.ts), y no mientras ella
// escribe. Unas abren una pantalla y otras dejan el mensaje escrito para que
// ella lo mande (nunca se envía solo). Se pueden descartar: la que descarta no
// vuelve en esa sesión.
//
// Es una máquina de estados en este orden, sin ofrecer nunca algo ya hecho:
// 1. algo por aprobar → «Revisar lo pendiente · N»
// 2. sin clientes → «Agregar mi primer {cliente}»
// 3. con clientes y sin ninguna cita ni cobro → «Agenda tu primera cita»
// 4. citas de hoy sin cobro → «Cobra mis citas de hoy»
// 5. cobros sin pagar → «Recuérdale a quien no ha pagado»
// 6. calendario sin conectar → «Conectar mi calendario» (nunca la primera)
// 7. si nada de lo anterior → «Mi agenda de hoy»
// Una señal que no se sabe (cargando o con error) no activa su regla.
import type { AccountSignals } from "./account-signals";
import type { Vocab } from "./business";

export type ShortcutId =
  | "aprobar"
  | "primer-cliente"
  | "primera-cita"
  | "cobrar-hoy"
  | "recordar"
  | "conectar"
  | "agenda";

export interface ChatShortcut {
  /** Para recordar cuál descartó. */
  id: ShortcutId;
  label: string;
  /** Texto que se deja en el cuadro para que ella lo mande. */
  draft?: string;
  /** Pantalla que abre. */
  href?: string;
  /** Para pintarla como la principal. */
  primary?: boolean;
}

export interface ShortcutState {
  signals: AccountSignals;
  /** Ella está escribiendo (hay texto en el cuadro). */
  typing: boolean;
  /** Las que descartó, y las que ya ofrece otra cosa en pantalla. */
  dismissed: ReadonlySet<string>;
  vocab: Pick<Vocab, "client">;
}

const MAX = 3;

/** «Agenda a Ana mañana a las 10» (o sin nombre si no se sabe). */
export function firstAppointmentDraft(firstName: string | null): string {
  return firstName
    ? `Agenda a ${firstName} mañana a las 10`
    : "Agenda una cita mañana a las 10";
}

/** Todos los atajos posibles (para revisar que cada ruta exista). */
export function allShortcuts(
  v: Pick<Vocab, "client">,
  firstName: string | null = null,
): ChatShortcut[] {
  return [
    { id: "aprobar", label: "Revisar lo pendiente", href: "/planes" },
    {
      id: "primer-cliente",
      label: `Agregar mi primer ${v.client}`,
      href: "/paciente/nuevo",
    },
    {
      id: "primera-cita",
      label: "Agenda tu primera cita",
      draft: firstAppointmentDraft(firstName),
    },
    {
      id: "cobrar-hoy",
      label: "Cobra mis citas de hoy",
      draft: "Cobra mis citas de hoy",
    },
    {
      id: "recordar",
      label: "Recuérdale a quien no ha pagado",
      draft: "Recuérdale a quien no ha pagado",
    },
    { id: "conectar", label: "Conectar mi calendario", href: "/conectores" },
    { id: "agenda", label: "Mi agenda de hoy", href: "/agenda" },
  ];
}

/** Qué reglas aplican ahora, en orden de prioridad (sin descartar nada). */
export function shortcutIds(sig: AccountSignals): ShortcutId[] {
  const ids: ShortcutId[] = [];
  const clients = sig.clients?.count ?? null;
  if (sig.pending !== null && sig.pending > 0) ids.push("aprobar");
  if (clients === 0) ids.push("primer-cliente");
  if (clients !== null && clients > 0 && sig.charges?.any === false)
    ids.push("primera-cita");
  if (sig.today !== null && sig.today > 0) ids.push("cobrar-hoy");
  if (sig.charges && sig.charges.unpaid > 0) ids.push("recordar");
  // «Mi agenda de hoy» solo cuando ya se sabe que no hay nada más urgente.
  const settled =
    sig.pending !== null &&
    clients !== null &&
    sig.charges !== null &&
    sig.today !== null;
  if (ids.length === 0 && settled) ids.push("agenda");
  // El calendario es secundario: nunca va primero.
  if (sig.calendar === false && ids.length > 0) ids.push("conectar");
  return ids;
}

/** Las sugerencias para este momento: de 0 a 3, la primera es la principal. */
export function chatShortcuts(st: ShortcutState): ChatShortcut[] {
  if (st.typing) return [];
  const all = new Map(
    allShortcuts(st.vocab, st.signals.clients?.firstName ?? null).map((s) => [
      s.id,
      s,
    ]),
  );
  const visible = shortcutIds(st.signals).filter((id) => !st.dismissed.has(id));
  // Si lo único que queda es el calendario, no se ofrece solo (nunca primero).
  if (visible[0] === "conectar") return [];
  return visible
    .slice(0, MAX)
    .map((id) => {
      const s = all.get(id) as ChatShortcut;
      return id === "aprobar"
        ? { ...s, label: `${s.label} · ${st.signals.pending}` }
        : s;
    })
    .map((s, i) => (i === 0 ? { ...s, primary: true } : s));
}
