import { describe, expect, it } from "vitest";
import {
  profileForm,
  profilePatch,
  type SavedProfile,
  validateProfileForm,
} from "./profile";

const PROFILE: SavedProfile = {
  name: "Mariana Lozano",
  clinic: "Nutrición Lozano",
  specialty: "Consultorio",
  priceMinor: 50_000,
  depositMinor: 0,
  depositPercent: 30,
  holder: "Mariana Lozano",
};

function roundTrip(p: SavedProfile) {
  const v = validateProfileForm(profileForm(p), { clabeRequired: false });
  if (!v.ok) throw new Error(JSON.stringify(v.errors));
  return v.values;
}

describe("perfil: anticipo de ida y vuelta", () => {
  it("sin cambios no manda nada (porcentaje, fijo o ninguno)", () => {
    expect(profilePatch(roundTrip(PROFILE), PROFILE)).toEqual({});
    const fixed = { ...PROFILE, depositMinor: 20_000, depositPercent: 0 };
    expect(profilePatch(roundTrip(fixed), fixed)).toEqual({});
    const old = { ...PROFILE, depositMinor: 0, depositPercent: undefined };
    expect(profileForm(old).deposit.mode).toBe("none");
    expect(profilePatch(roundTrip(old), old)).toEqual({});
  });

  it("pasar de porcentaje a fijo manda los dos (el otro en 0)", () => {
    const f = profileForm(PROFILE);
    const v = validateProfileForm(
      { ...f, deposit: { mode: "fixed", percent: "", fixed: "200" } },
      { clabeRequired: false },
    );
    expect(v.ok).toBe(true);
    if (!v.ok) return;
    expect(profilePatch(v.values, PROFILE)).toEqual({
      depositMinor: 20_000,
      depositPercent: 0,
    });
  });

  it("el fijo debe ser menor que el precio que está en el formulario", () => {
    const f = profileForm(PROFILE);
    const v = validateProfileForm(
      {
        ...f,
        price: "150",
        deposit: { mode: "fixed", percent: "", fixed: "200" },
      },
      { clabeRequired: false },
    );
    expect(v.ok).toBe(false);
    if (v.ok) return;
    expect(v.errors.deposit).toMatch(/menor que el precio/);
  });
});
