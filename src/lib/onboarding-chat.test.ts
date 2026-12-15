import { describe, expect, it } from "vitest";
import {
  answerText,
  FIELD_STEPS,
  fieldError,
  firstMissing,
  firstName,
  INTRO,
  nextStep,
  question,
  STEP_SPECS,
  transcript,
} from "./onboarding-chat";
import { emptyProfileForm, type ProfileForm } from "./profile";

const FULL: ProfileForm = {
  name: "Mariana Lozano",
  clinic: "Nutrición Lozano",
  specialty: "",
  price: "550",
  deposit: "",
  clabe: "032180000118359719",
  holder: "Mariana Lozano",
};

describe("alta como plática", () => {
  it("se presenta antes de pedir datos y enseña al equipo", () => {
    const t = transcript("name", emptyProfileForm);
    expect(t.slice(0, INTRO.length)).toEqual(INTRO);
    expect(INTRO.some((m) => m.card === "team")).toBe(true);
    expect(INTRO.map((m) => m.text).join(" ")).toMatch(/¡Ya cayó!/);
    expect(t.at(-1)?.text).toMatch(/¿Cómo te llamas\?/);
  });

  it("pide los campos en orden y termina en el resumen", () => {
    let step: ReturnType<typeof nextStep> = "name";
    const seen: string[] = [];
    while (step !== "summary") {
      seen.push(step);
      step = nextStep(step);
    }
    expect(seen).toEqual([...FIELD_STEPS]);
    expect(nextStep("summary")).toBe("summary");
  });

  it("valida cada campo con las mismas reglas del formulario (CLABE con dígito de control)", () => {
    expect(fieldError("name", "M")).toMatch(/nombre/);
    expect(fieldError("name", "Mariana")).toBeNull();
    expect(fieldError("price", "abc")).toMatch(/precio/);
    expect(fieldError("price", "550")).toBeNull();
    expect(fieldError("deposit", "")).toBeNull();
    expect(fieldError("deposit", "x")).toMatch(/anticipo/);
    expect(fieldError("clabe", "12345")).toBe("La CLABE tiene 18 dígitos.");
    expect(fieldError("clabe", "032180000118359710")).toMatch(/último dígito/);
    expect(fieldError("clabe", "0321 8000 0118 3597 19")).toBeNull();
    expect(fieldError("specialty", "")).toBeNull();
  });

  it("solo especialidad y anticipo se pueden saltar", () => {
    const optional = FIELD_STEPS.filter((f) => STEP_SPECS[f].optional);
    expect(optional).toEqual(["specialty", "deposit"]);
  });

  it("El Banco pide la CLABE y el titular", () => {
    expect(STEP_SPECS.clabe.agent).toBe("banco");
    expect(STEP_SPECS.holder.agent).toBe("banco");
    expect(STEP_SPECS.name.agent).toBe("en-corto");
  });

  it("la respuesta de la CLABE se ve enmascarada en la plática", () => {
    expect(answerText("clabe", FULL)).toBe("•••• 9719");
    const t = transcript("summary", FULL);
    expect(t.map((m) => m.text).join(" ")).not.toContain("032180000118359719");
  });

  it("los campos saltados se dicen con palabras", () => {
    expect(answerText("specialty", FULL)).toBe("Prefiero no decirlo");
    expect(answerText("deposit", FULL)).toBe("No pido anticipo");
    expect(answerText("price", FULL)).toBe("$550");
  });

  it("le habla por su nombre", () => {
    expect(firstName("  Mariana Lozano ")).toBe("Mariana");
    expect(question("clinic", FULL)).toMatch(/Mariana/);
  });

  it("al retomar un borrador va a lo que falta (la CLABE se vuelve a escribir)", () => {
    expect(firstMissing({ ...FULL, clabe: "" })).toBe("clabe");
    expect(firstMissing(emptyProfileForm)).toBe("name");
    expect(firstMissing(FULL)).toBe("summary");
    expect(question("clabe", FULL, { savedClabe: "•••• 9719" })).toMatch(
      /•••• 9719/,
    );
  });

  it("la plática alterna pregunta y respuesta por cada campo contestado", () => {
    const t = transcript("price", FULL).slice(INTRO.length);
    expect(t.map((m) => m.from)).toEqual([
      "en-corto",
      "tu",
      "en-corto",
      "tu",
      "quien",
      "tu",
      "en-corto",
    ]);
  });
});
