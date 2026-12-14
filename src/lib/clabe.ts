// Validación de CLABE (18 dígitos) con su dígito de control, del lado del
// cliente solo para avisar antes de mandar; el backend valida de nuevo.
//
// Algoritmo de Banxico: cada uno de los primeros 17 dígitos se multiplica por
// 3, 7, 1 (en ciclo); de cada producto se toma el módulo 10 y se suman. El
// dígito de control es (10 - suma mod 10) mod 10.

const WEIGHTS = [3, 7, 1] as const;

export type ClabeCheck =
  | { ok: true; clabe: string }
  | { ok: false; reason: "formato" | "control" };

/** Quita espacios y guiones que la gente escribe al copiar la CLABE. */
export function normalizeClabe(input: string): string {
  return input.replace(/[\s-]/g, "");
}

export function clabeCheckDigit(first17: string): number {
  if (!/^\d{17}$/.test(first17)) {
    throw new Error("Se esperaban 17 dígitos");
  }
  let sum = 0;
  for (let i = 0; i < 17; i++) {
    const weight = WEIGHTS[i % 3] ?? 1;
    sum += (Number(first17[i]) * weight) % 10;
  }
  return (10 - (sum % 10)) % 10;
}

export function checkClabe(input: string): ClabeCheck {
  const clabe = normalizeClabe(input);
  if (!/^\d{18}$/.test(clabe)) return { ok: false, reason: "formato" };
  const expected = clabeCheckDigit(clabe.slice(0, 17));
  if (expected !== Number(clabe[17])) return { ok: false, reason: "control" };
  return { ok: true, clabe };
}

export function clabeError(input: string): string | null {
  const r = checkClabe(input);
  if (r.ok) return null;
  return r.reason === "formato"
    ? "La CLABE tiene 18 dígitos."
    : "Revisa la CLABE: el último dígito no coincide.";
}
