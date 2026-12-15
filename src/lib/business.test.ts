import { describe, expect, it } from "vitest";
import {
  BUSINESS_OPTIONS,
  businessOption,
  isBusinessKind,
  kindFromSpecialty,
  vocab,
} from "./business";

describe("giro del negocio", () => {
  it("cada opción cabe en `specialty` (40) y se lee de vuelta", () => {
    for (const o of BUSINESS_OPTIONS) {
      expect(o.specialty.length).toBeLessThanOrEqual(40);
      expect(kindFromSpecialty(o.specialty)).toBe(o.kind);
      expect(businessOption(o.kind)).toBe(o);
      expect(isBusinessKind(o.kind)).toBe(true);
    }
    expect(isBusinessKind("tienda")).toBe(false);
  });

  it("las especialidades de salud de antes cuentan como consultorio", () => {
    expect(kindFromSpecialty("Nutrición")).toBe("consultorio");
    expect(kindFromSpecialty("psicología clínica")).toBe("consultorio");
    expect(kindFromSpecialty("Odontopediatría")).toBe("consultorio");
    expect(kindFromSpecialty("Barbería")).toBeNull();
    expect(kindFromSpecialty("")).toBeNull();
    expect(kindFromSpecialty(undefined)).toBeNull();
  });

  it("las palabras siguen al giro; sin giro, neutras", () => {
    expect(vocab("consultorio")).toMatchObject({
      client: "paciente",
      visit: "consulta",
      place: "tu consultorio",
    });
    expect(vocab("clases")).toMatchObject({ client: "alumno", visit: "clase" });
    expect(vocab("domicilio")).toMatchObject({
      client: "cliente",
      visit: "servicio",
    });
    expect(vocab(null)).toMatchObject({
      client: "cliente",
      visit: "cita",
      place: "tu negocio",
    });
  });
});
