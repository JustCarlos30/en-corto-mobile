import { describe, expect, it } from "vitest";
import {
  changeLabel,
  clabeCounter,
  clabeSupport,
  emptySignupForm,
  firstMissing,
  firstName,
  holderOf,
  holderSelfLabel,
  nextScreen,
  parseSaved,
  previousScreen,
  progress,
  resumeForm,
  reviewRows,
  type Screen,
  type SignupForm,
  STEP_COPY,
  STEPS,
  stepCount,
  stepError,
  toProfileForm,
  toSaved,
} from "./signup-steps";

const CLABE = "032180000118359719";
const FULL: SignupForm = {
  name: "Mariana Lozano",
  clinic: "Nutrición Lozano",
  price: "550",
  clabe: CLABE,
  holder: "",
  holderOther: false,
};

describe("alta en pasos", () => {
  it("son cinco pasos en orden y luego la revisión", () => {
    expect(STEPS).toEqual(["name", "clinic", "price", "clabe", "holder"]);
    let s: Screen = "name";
    const seen: Screen[] = [];
    while (s !== "review") {
      seen.push(s);
      s = nextScreen(s, false);
    }
    expect(seen).toEqual([...STEPS]);
    expect(stepCount("name")).toBe("1 de 5");
    expect(stepCount("holder")).toBe("5 de 5");
    expect(progress("review")).toBe(1);
  });

  it("solo el primer paso dice cuántos son", () => {
    expect(STEP_COPY.name.support).toBe("Son 5 pasos. Ten a la mano tu CLABE.");
    expect(STEP_COPY.clinic.support).toBeUndefined();
    expect(STEP_COPY.holder.support).toBeUndefined();
  });

  it("en el paso 1 no hay atrás", () => {
    expect(previousScreen("name", false)).toBeNull();
    expect(previousScreen("clinic", false)).toBe("name");
    expect(previousScreen("review", false)).toBe("holder");
  });

  it("«Cambiar» desde la revisión regresa a la revisión", () => {
    expect(nextScreen("clinic", true)).toBe("review");
    expect(nextScreen("name", true)).toBe("review");
    expect(previousScreen("price", true)).toBe("review");
  });

  it("valida con las reglas del formulario (CLABE con dígito de control)", () => {
    const f = { ...emptySignupForm };
    expect(stepError("name", { ...f, name: "M" })).toMatch(/nombre/);
    expect(stepError("name", { ...f, name: "Mariana" })).toBeNull();
    expect(stepError("price", { ...f, price: "abc" })).toMatch(/precio/);
    expect(stepError("price", { ...f, price: "550" })).toBeNull();
    expect(stepError("clabe", { ...f, clabe: "12345" })).toBe(
      "La CLABE tiene 18 dígitos.",
    );
    expect(stepError("clabe", { ...f, clabe: "032180000118359710" })).toMatch(
      /último dígito/,
    );
    expect(stepError("clabe", { ...f, clabe: CLABE })).toBeNull();
  });

  it("anticipo 0 y sin especialidad", () => {
    const p = toProfileForm(FULL);
    expect(p.deposit).toBe("");
    expect(p.specialty).toBe("");
    expect(STEP_COPY.price.support).toBe(
      "El anticipo lo agregas después en Ajustes.",
    );
  });

  it("el titular es ella, salvo que diga que es de otra persona", () => {
    expect(holderOf(FULL)).toBe("Mariana Lozano");
    const other = { ...FULL, holderOther: true, holder: "Jorge Ruiz" };
    expect(holderOf(other)).toBe("Jorge Ruiz");
    expect(stepError("holder", { ...other, holder: "" })).toMatch(/titular/);
  });

  it("la CLABE cuenta dígitos (sin agrupar al escribir)", () => {
    expect(clabeCounter("032180000118")).toBe("12 de 18");
    expect(clabeSupport()).toBe("Ahí te llega lo que cobras.");
    expect(clabeSupport("•••• 1234")).toBe(
      "Ya teníamos •••• 1234. Escríbela completa otra vez.",
    );
  });

  it("la revisión enseña la CLABE enmascarada y el precio en pesos", () => {
    const rows = reviewRows(FULL);
    expect(rows.map((r) => r.label)).toEqual([
      "Nombre",
      "Consultorio",
      "Consulta",
      "CLABE",
      "Titular",
    ]);
    expect(rows.find((r) => r.step === "price")?.value).toBe("$550");
    expect(rows.find((r) => r.step === "clabe")?.value).toBe("•••• 9719");
    expect(JSON.stringify(rows)).not.toContain(CLABE);
  });

  it("guarda el avance sin la CLABE completa", () => {
    const saved = toSaved(FULL);
    const raw = JSON.stringify(saved);
    expect(raw).not.toContain(CLABE);
    expect(raw).not.toContain("0321800001");
    expect(saved.clabeMasked).toBe("•••• 9719");
    const back = parseSaved(raw);
    expect(back?.name).toBe("Mariana Lozano");
    expect(parseSaved("{roto")).toBeNull();
    // Aunque alguien meta la CLABE a mano, no se lee.
    expect(
      parseSaved(
        JSON.stringify({ ...saved, clabe: CLABE, clabeMasked: CLABE }),
      ),
    ).not.toHaveProperty("clabe");
  });

  it("al volver retoma en el primer paso que falta (la CLABE se vuelve a escribir)", () => {
    const form = resumeForm(null, parseSaved(JSON.stringify(toSaved(FULL))));
    expect(form.clabe).toBe("");
    expect(firstMissing(form)).toBe("clabe");
    expect(firstMissing(emptySignupForm)).toBe("name");
    expect(firstMissing({ ...FULL, clinic: "" })).toBe("clinic");
    expect(firstMissing(FULL)).toBe("review");
  });

  it("retoma el borrador del servidor si no hay nada guardado aquí", () => {
    const form = resumeForm(
      {
        name: "Mariana Lozano",
        clinic: "Nutrición Lozano",
        price: "550",
        holder: "Jorge Ruiz",
      },
      null,
    );
    expect(form.holderOther).toBe(true);
    expect(form.holder).toBe("Jorge Ruiz");
  });

  it("el titular usa el nombre completo y «Cambiar» dice qué cambia", () => {
    expect(holderSelfLabel("Mariana Lozano")).toBe(
      "Sí, a nombre de Mariana Lozano",
    );
    expect(changeLabel("Nombre")).toBe("Cambiar nombre");
    expect(changeLabel("Consultorio")).toBe("Cambiar consultorio");
    expect(changeLabel("CLABE")).toBe("Cambiar CLABE");
    expect(STEP_COPY.price.placeholder).toBe("");
  });

  it("le habla por su nombre", () => {
    expect(firstName("  Mariana Lozano ")).toBe("Mariana");
  });
});
