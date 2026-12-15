// Sugerencias arriba del cuadro de texto del chat: pocas (de 1 a 3), según lo
// que pasa ahora, y no mientras ella escribe. Unas abren una pantalla y otras
// dejan el mensaje escrito para que ella lo mande (nunca se envía solo). Se
// pueden descartar: la que descarta no vuelve en esa sesión.
import type { Vocab } from "./business";

export interface ChatShortcut {
  /** Para recordar cuál descartó. */
  id: string;
  label: string;
  /** Texto que se deja en el cuadro para que ella lo mande. */
  draft?: string;
  /** Pantalla que abre. */
  href?: string;
  /** Para pintarla como la principal. */
  primary?: boolean;
}

export interface ShortcutState {
  /** Pasos por aprobar. */
  pending: number;
  /** Cuenta nueva: todavía no tiene clientes. */
  noClients: boolean;
  /** Ella está escribiendo (hay texto en el cuadro). */
  typing: boolean;
  /** Las que descartó. */
  dismissed: ReadonlySet<string>;
  vocab: Pick<Vocab, "client">;
}

const MAX = 3;

/** Todos los atajos posibles (para revisar que cada ruta exista). */
export function allShortcuts(v: Pick<Vocab, "client">): ChatShortcut[] {
  return [
    { id: "aprobar", label: "Revisar lo pendiente", href: "/planes" },
    {
      id: "primer-cliente",
      label: `Agregar mi primer ${v.client}`,
      href: "/paciente/nuevo",
    },
    { id: "conectar", label: "Conectar mi calendario", href: "/conectores" },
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
    { id: "agenda", label: "Mi agenda de hoy", href: "/agenda" },
  ];
}

/** Las sugerencias para este momento: de 0 a 3, la primera es la principal. */
export function chatShortcuts(st: ShortcutState): ChatShortcut[] {
  if (st.typing) return [];
  const all = new Map(allShortcuts(st.vocab).map((s) => [s.id, s]));
  const ids =
    st.pending > 0
      ? ["aprobar", "cobrar-hoy"]
      : st.noClients
        ? ["primer-cliente", "conectar"]
        : ["cobrar-hoy", "recordar", "agenda"];
  const list = ids
    .filter((id) => !st.dismissed.has(id))
    .map((id) => {
      const s = all.get(id) as ChatShortcut;
      return id === "aprobar"
        ? { ...s, label: `${s.label} · ${st.pending}` }
        : s;
    })
    .slice(0, MAX);
  return list.map((s, i) => (i === 0 ? { ...s, primary: true } : s));
}
