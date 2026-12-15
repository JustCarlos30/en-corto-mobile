import { describe, expect, it } from "vitest";
import {
  afterPriceChange,
  changeLabel,
  clabeCounter,
  clabeSupport,
  emptySignupForm,
  firstMissing,
  firstName,
  holderOf,
  holderSelfLabel,
  liveHint,
  nextScreen,
  parseSaved,
  previousScreen,
  priceOf,
  progress,
  resumeForm,
  reviewRows,
  type Screen,
  type SignupForm,
  STEPS,
  signupBody,
  stepCopy,
  stepCount,
  stepError,
  toProfileForm,
  toSaved,
} from "./signup-steps";

const CLABE = "032180000118359719";
const FULL: SignupForm = {
  name: "Mariana Lozano",
  kind: "consultorio",
  clinic: "Nutrición Lozano",
  price: "550",
  deposit: { mode: "none", percent: "", fixed: "" },
  clabe: CLABE,
  holder: "",
  holderOther: false,
};

describe("alta en pasos", () => {
  it("son siete pasos en orden (el anticipo tras el precio) y luego la revisión", () => {
    expect(STEPS).toEqual([
      "name",
      "kind",
      "clinic",
      "price",
      "deposit",
      "clabe",
      "holder",
    ]);
    let s: Screen = "name";
    const seen: Screen[] = [];
    while (s !== "review") {
      seen.push(s);
      s = nextScreen(s, false);
    }
    expect(seen).toEqual([...STEPS]);
    expect(stepCount("name")).toBe("1 de 7");
    expect(stepCount("deposit")).toBe("5 de 7");
    expect(stepCount("holder")).toBe("7 de 7");
    expect(progress("review")).toBe(1);
  });

  it("cada pregunta dice por qué se pide, con las palabras del negocio", () => {
    for (const st of STEPS)
      expect(stepCopy(st, null).why.length).toBeGreaterThan(10);
    expect(stepCopy("name", null).why).toContain("Son 7 pasos");
    expect(stepCopy("clabe", null).why).toBe(
      "Para que los cobros CoDi lleguen directo a tu cuenta.",
    );
    expect(stepCopy("clinic", "consultorio").title).toBe(
      "¿Cómo se llama tu consultorio?",
    );
    expect(stepCopy("clinic", "estudio").title).toBe(
      "¿Cómo se llama tu estudio?",
    );
    expect(stepCopy("clinic", null).title).toBe("¿Cómo se llama tu negocio?");
    expect(stepCopy("price", "consultorio").title).toBe(
      "¿Cuánto cobras por consulta?",
    );
    expect(stepCopy("price", "clases").title).toBe("¿Cuánto cobras por clase?");
    expect(stepCopy("clinic", "clases").why).toContain("alumnos");
  });

  it("pide el tipo de negocio antes de seguir", () => {
    expect(stepError("kind", { ...FULL, kind: null })).toMatch(/Elige/);
    expect(stepError("kind", FULL)).toBeNull();
    expect(firstMissing({ ...FULL, kind: null })).toBe("kind");
  });

  it("en el paso 1 no hay atrás", () => {
    expect(previousScreen("name", false)).toBeNull();
    expect(previousScreen("kind", false)).toBe("name");
    expect(previousScreen("clinic", false)).toBe("kind");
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

  it("el giro viaja en `specialty` y el anticipo tal como lo eligió", () => {
    const p = toProfileForm(FULL);
    expect(p.deposit.mode).toBe("none");
    expect(p.specialty).toBe("Consultorio");
    expect(toProfileForm({ ...FULL, kind: null }).specialty).toBe("");
    expect(stepCopy("price", null).why).not.toContain("Ajustes");
  });

  it("pregunta el anticipo con las palabras del negocio y dice por qué", () => {
    expect(stepCopy("deposit", null).title).toBe(
      "¿Pides anticipo para apartar la cita?",
    );
    expect(stepCopy("deposit", "consultorio").title).toBe(
      "¿Pides anticipo para apartar la consulta?",
    );
    expect(stepCopy("deposit", "domicilio").title).toBe(
      "¿Pides anticipo para apartar el servicio?",
    );
    expect(stepCopy("deposit", "clases").why).toMatch(
      /^Con anticipo, tu alumno aparta su clase pagando solo una parte/,
    );
    expect(stepCopy("deposit", null).why).toContain(
      "Lo cambias cuando quieras",
    );
  });

  it("el anticipo hay que contestarlo; porcentaje de 1 a 90 y fijo menor que el precio", () => {
    const d = (deposit: SignupForm["deposit"]) => ({ ...FULL, deposit });
    expect(
      stepError("deposit", d({ mode: null, percent: "", fixed: "" })),
    ).toBe("Elige una opción.");
    expect(firstMissing(d({ mode: null, percent: "", fixed: "" }))).toBe(
      "deposit",
    );
    expect(
      stepError("deposit", d({ mode: "none", percent: "", fixed: "" })),
    ).toBeNull();
    for (const bad of ["", "0", "91", "100", "abc"])
      expect(
        stepError("deposit", d({ mode: "percent", percent: bad, fixed: "" })),
      ).toMatch(/de 1 a 90/);
    for (const ok of ["1", "30", "90"])
      expect(
        stepError("deposit", d({ mode: "percent", percent: ok, fixed: "" })),
      ).toBeNull();
    expect(
      stepError("deposit", d({ mode: "fixed", percent: "", fixed: "0" })),
    ).toMatch(/pesos/);
    expect(
      stepError("deposit", d({ mode: "fixed", percent: "", fixed: "550" })),
    ).toBe("El anticipo debe ser menor que el precio ($550).");
    expect(
      stepError("deposit", d({ mode: "fixed", percent: "", fixed: "549.50" })),
    ).toBeNull();
  });

  it("si baja el precio desde la revisión y el fijo ya no cabe, pasa por el anticipo", () => {
    const fixed = {
      ...FULL,
      deposit: { mode: "fixed" as const, percent: "", fixed: "300" },
    };
    expect(afterPriceChange(fixed)).toBe("review");
    expect(afterPriceChange({ ...fixed, price: "300" })).toBe("deposit");
    expect(
      afterPriceChange({
        ...FULL,
        price: "100",
        deposit: { mode: "percent", percent: "50", fixed: "" },
      }),
    ).toBe("review");
    expect(priceOf({ ...FULL, price: "abc" })).toBeNull();
    expect(priceOf(FULL)).toBe(55_000);
  });

  it("el alta manda depositPercent o depositMinor, nunca los dos", () => {
    const base = {
      name: "Mariana Lozano",
      clinic: "Nutrición Lozano",
      specialty: "Consultorio",
      priceMinor: 55_000,
      holder: "Mariana Lozano",
      clabe: CLABE,
    };
    expect(signupBody(FULL)).toEqual({ ...base, depositMinor: 0 });
    expect(
      signupBody({
        ...FULL,
        deposit: { mode: "percent", percent: "30", fixed: "" },
      }),
    ).toEqual({ ...base, depositMinor: 0, depositPercent: 30 });
    expect(
      signupBody({
        ...FULL,
        deposit: { mode: "fixed", percent: "", fixed: "150" },
      }),
    ).toEqual({ ...base, depositMinor: 15_000 });
    // Sin contestar no hay cuerpo.
    expect(
      signupBody({ ...FULL, deposit: { mode: null, percent: "", fixed: "" } }),
    ).toBeNull();
  });

  it("el titular es ella, salvo que diga que es de otra persona", () => {
    expect(holderOf(FULL)).toBe("Mariana Lozano");
    const other = { ...FULL, holderOther: true, holder: "Jorge Ruiz" };
    expect(holderOf(other)).toBe("Jorge Ruiz");
    expect(stepError("holder", { ...other, holder: "" })).toMatch(/titular/);
  });

  it("la CLABE cuenta dígitos (sin agrupar al escribir)", () => {
    expect(clabeCounter("032180000118")).toBe("12 de 18");
    expect(clabeSupport()).toBe(
      "Para que los cobros CoDi lleguen directo a tu cuenta.",
    );
    expect(clabeSupport("•••• 1234")).toBe(
      "Ya teníamos •••• 1234. Escríbela completa otra vez.",
    );
  });

  it("la revisión enseña la CLABE enmascarada y el precio en pesos", () => {
    const rows = reviewRows(FULL);
    expect(rows.map((r) => r.label)).toEqual([
      "Nombre",
      "Tipo de negocio",
      "Negocio",
      "Precio por consulta",
      "Anticipo",
      "CLABE",
      "Titular",
    ]);
    expect(rows.find((r) => r.step === "kind")?.value).toBe("Consultorio");
    expect(rows.find((r) => r.step === "price")?.value).toBe("$550");
    expect(rows.find((r) => r.step === "deposit")?.value).toBe("Sin anticipo");
    expect(
      reviewRows({
        ...FULL,
        deposit: { mode: "percent", percent: "30", fixed: "" },
      }).find((r) => r.step === "deposit")?.value,
    ).toBe("30 % del total ($165)");
    expect(
      reviewRows({
        ...FULL,
        deposit: { mode: "fixed", percent: "", fixed: "200" },
      }).find((r) => r.step === "deposit")?.value,
    ).toBe("$200 fijo");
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
    expect(back?.kind).toBe("consultorio");
    expect(back?.deposit).toEqual({ mode: "none", percent: "", fixed: "" });
    const pct = parseSaved(
      JSON.stringify(
        toSaved({
          ...FULL,
          deposit: { mode: "percent", percent: "30", fixed: "" },
        }),
      ),
    );
    expect(pct?.deposit).toEqual({ mode: "percent", percent: "30", fixed: "" });
    expect(
      parseSaved(JSON.stringify({ deposit: { mode: "raro" } }))?.deposit,
    ).toBeUndefined();
    // Sin contestar no se guarda: al volver se pregunta otra vez.
    expect(
      toSaved({ ...FULL, deposit: { mode: null, percent: "", fixed: "" } }),
    ).not.toHaveProperty("deposit");
    expect(
      parseSaved(JSON.stringify({ kind: "tienda" }))?.kind,
    ).toBeUndefined();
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
        specialty: "Nutrición",
      },
      null,
    );
    expect(form.kind).toBe("consultorio");
    // Un 0 en el borrador no dice si ya contestó: se pregunta.
    expect(form.deposit.mode).toBeNull();
    expect(firstMissing({ ...form, clabe: CLABE })).toBe("deposit");
    expect(form.holderOther).toBe(true);
    expect(form.holder).toBe("Jorge Ruiz");
  });

  it("el titular usa el nombre completo y «Cambiar» dice qué cambia", () => {
    expect(holderSelfLabel("Mariana Lozano")).toBe(
      "Sí, a nombre de Mariana Lozano",
    );
    expect(changeLabel("Nombre")).toBe("Cambiar nombre");
    expect(changeLabel("Negocio")).toBe("Cambiar negocio");
    expect(changeLabel("CLABE")).toBe("Cambiar CLABE");
  });

  it("le habla por su nombre", () => {
    expect(firstName("  Mariana Lozano ")).toBe("Mariana");
  });

  it("avisa al momento, sin regañar mientras escribe", () => {
    const f = { ...FULL };
    expect(liveHint("name", { ...f, name: "M" })).toBeNull();
    expect(liveHint("name", f)).toEqual({
      tone: "ok",
      text: "Mucho gusto, Mariana.",
    });
    expect(liveHint("price", { ...f, price: "" })).toBeNull();
    expect(liveHint("price", f)).toEqual({
      tone: "ok",
      text: "Cada consulta se cobrará en $550.",
    });
    expect(liveHint("price", { ...f, price: "abc" })?.tone).toBe("bad");
    expect(liveHint("clabe", { ...f, clabe: "0321800001" })).toEqual({
      tone: "info",
      text: "Faltan 8 dígitos.",
    });
    expect(liveHint("clabe", { ...f, clabe: "03218000011835971" })?.text).toBe(
      "Falta 1 dígito.",
    );
    expect(liveHint("clabe", f)?.tone).toBe("ok");
    expect(liveHint("clabe", { ...f, clabe: "032180000118359710" })?.tone).toBe(
      "bad",
    );
  });
});
