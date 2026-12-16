// Texto de un mensaje del equipo en bloques para pintarlo con estilo, sin
// cambiar el contrato: el backend manda texto plano con un formato fijo
// (agenda del día, lista de clientes, cobros…):
//   «Con cobro:»                         → encabezado de bloque
//   «• 19:00 · Ana · $550 · sin pagar»   → fila de lista (partes por « · »)
//   lo demás                             → párrafo
// Las filas seguidas forman una sola lista (una caja en pantalla).

export interface MessageRow {
  /** Hora («19:00») o «todo el día»; null si la fila no empieza con hora. */
  time: string | null;
  /** Lo principal (el nombre). */
  title: string;
  /** El resto de las partes, en orden. */
  details: string[];
}

export type MessageBlock =
  | { kind: "paragraph"; text: string }
  | { kind: "heading"; text: string }
  | { kind: "list"; rows: MessageRow[] };

const BULLET = /^\s*•\s+/;
const TIME = /^(?:\d{1,2}:\d{2}|todo el día)$/i;

/** «19:00 · Ana · $550» → hora, nombre y detalles. */
export function parseRow(line: string): MessageRow {
  const parts = line
    .replace(BULLET, "")
    .split(" · ")
    .map((p) => p.trim())
    .filter(Boolean);
  const time = parts[0] && TIME.test(parts[0]) ? (parts.shift() ?? null) : null;
  return { time, title: parts.shift() ?? "", details: parts };
}

/** Bloques del texto, en orden. Un texto sin formato es un solo párrafo. */
export function messageBlocks(text: string): MessageBlock[] {
  const blocks: MessageBlock[] = [];
  let paragraph: string[] = [];
  const flush = () => {
    const joined = paragraph.join("\n").trim();
    if (joined) blocks.push({ kind: "paragraph", text: joined });
    paragraph = [];
  };
  for (const raw of text.split("\n")) {
    const line = raw.trimEnd();
    if (BULLET.test(line)) {
      flush();
      const row = parseRow(line);
      const last = blocks[blocks.length - 1];
      if (last?.kind === "list") last.rows.push(row);
      else blocks.push({ kind: "list", rows: [row] });
      continue;
    }
    const trimmed = line.trim();
    // Encabezado: corto, termina en «:» y no es una oración larga.
    if (trimmed.endsWith(":") && trimmed.length <= 60 && trimmed.length > 1) {
      flush();
      blocks.push({ kind: "heading", text: trimmed.slice(0, -1) });
      continue;
    }
    paragraph.push(line);
  }
  flush();
  return blocks;
}

/** ¿Vale la pena pintarlo en bloques? (si es un párrafo solo, no). */
export function hasStructure(blocks: readonly MessageBlock[]): boolean {
  return blocks.some((b) => b.kind !== "paragraph");
}
