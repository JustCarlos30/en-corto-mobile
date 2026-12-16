import { describe, expect, it } from "vitest";
import { hasStructure, messageBlocks, parseRow } from "./message-blocks";

const AGENDA =
  "Hoy tienes 1 cita con cobro y 3 en tu calendario.\nCon cobro:\n• 19:00 · Carlos Jarero · $550 · invitación enviada, sin pagar\nOtros eventos:\n• 17:00 · Cita Mamá\n• todo el día · Vacaciones";

describe("bloques de un mensaje del equipo", () => {
  it("separa párrafo, encabezados y listas de la agenda", () => {
    expect(messageBlocks(AGENDA)).toEqual([
      {
        kind: "paragraph",
        text: "Hoy tienes 1 cita con cobro y 3 en tu calendario.",
      },
      { kind: "heading", text: "Con cobro" },
      {
        kind: "list",
        rows: [
          {
            time: "19:00",
            title: "Carlos Jarero",
            details: ["$550", "invitación enviada, sin pagar"],
          },
        ],
      },
      { kind: "heading", text: "Otros eventos" },
      {
        kind: "list",
        rows: [
          { time: "17:00", title: "Cita Mamá", details: [] },
          { time: "todo el día", title: "Vacaciones", details: [] },
        ],
      },
    ]);
  });

  it("una lista sin hora (clientes) usa el primer segmento como nombre", () => {
    expect(parseRow("• Ana López · 55 1234 5678 · acepta mensajes")).toEqual({
      time: null,
      title: "Ana López",
      details: ["55 1234 5678", "acepta mensajes"],
    });
  });

  it("filas seguidas son una sola lista; texto plano es un párrafo", () => {
    const blocks = messageBlocks("Tus clientes:\n• Ana\n• Luis\nListo.");
    expect(blocks.map((b) => b.kind)).toEqual(["heading", "list", "paragraph"]);
    expect(hasStructure(blocks)).toBe(true);
    const plain = messageBlocks("Te preparo el cobro de Ana para mañana.");
    expect(plain).toEqual([
      { kind: "paragraph", text: "Te preparo el cobro de Ana para mañana." },
    ]);
    expect(hasStructure(plain)).toBe(false);
  });

  it("una oración larga que termina en «:» no es encabezado", () => {
    const long =
      "Estas son las citas que encontré en tu calendario para la semana que entra:";
    expect(messageBlocks(long)[0]?.kind).toBe("paragraph");
  });
});
