// Validación del formulario de datos del consultorio (alta y perfil), con los
// mismos límites del contrato. Solo avisa antes de mandar; el backend decide.
import { checkClabe, clabeError } from "./clabe";
import { parsePesos } from "./format";

export interface ProfileForm {
  name: string;
  clinic: string;
  specialty: string;
  price: string;
  deposit: string;
  clabe: string;
  holder: string;
}

export type ProfileErrors = Partial<Record<keyof ProfileForm, string>>;

export interface ProfileValues {
  name: string;
  clinic: string;
  specialty?: string;
  priceMinor: number;
  depositMinor: number;
  clabe?: string;
  holder: string;
}

export const emptyProfileForm: ProfileForm = {
  name: "",
  clinic: "",
  specialty: "",
  price: "",
  deposit: "",
  clabe: "",
  holder: "",
};

export function validateProfileForm(
  f: ProfileForm,
  opts: { clabeRequired: boolean },
): { ok: true; values: ProfileValues } | { ok: false; errors: ProfileErrors } {
  const errors: ProfileErrors = {};
  const name = f.name.trim();
  const clinic = f.clinic.trim();
  const holder = f.holder.trim();
  const specialty = f.specialty.trim();
  if (name.length < 2 || name.length > 60)
    errors.name = "Escribe tu nombre (2 a 60 letras).";
  if (clinic.length < 2 || clinic.length > 60)
    errors.clinic = "Escribe el nombre de tu negocio (2 a 60 letras).";
  if (specialty.length > 40) errors.specialty = "Máximo 40 letras.";
  const price = parsePesos(f.price);
  if (price === null || price < 100 || price > 10_000_000) {
    errors.price = "Escribe el precio en pesos (de $1 a $100,000).";
  }
  const deposit = f.deposit.trim() === "" ? 0 : parsePesos(f.deposit);
  if (deposit === null)
    errors.deposit = "Escribe el anticipo en pesos, o déjalo vacío.";
  const clabeInput = f.clabe.trim();
  if (clabeInput || opts.clabeRequired) {
    const e = clabeError(clabeInput);
    if (e) errors.clabe = e;
  }
  if (holder.length < 2 || holder.length > 80)
    errors.holder = "Escribe el nombre del titular de la cuenta.";

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  const clabe = checkClabe(clabeInput);
  return {
    ok: true,
    values: {
      name,
      clinic,
      ...(specialty ? { specialty } : {}),
      priceMinor: price as number,
      depositMinor: deposit as number,
      ...(clabe.ok ? { clabe: clabe.clabe } : {}),
      holder,
    },
  };
}
