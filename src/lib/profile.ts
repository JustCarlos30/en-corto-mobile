// Validación del formulario de datos del consultorio (alta y perfil), con los
// mismos límites del contrato. Solo avisa antes de mandar; el backend decide.
import { checkClabe, clabeError } from "./clabe";
import {
  choiceFromProfile,
  type DepositChoice,
  depositError,
  depositPatch,
  depositValues,
  emptyDeposit,
} from "./deposit";
import { parsePesos, pesosInput } from "./format";

export interface ProfileForm {
  name: string;
  clinic: string;
  specialty: string;
  price: string;
  /** Ninguno, porcentaje o fijo (lib/deposit.ts). */
  deposit: DepositChoice;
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
  /** 0 a 90; a lo más uno de los dos anticipos es mayor que 0. */
  depositPercent: number;
  clabe?: string;
  holder: string;
}

export const emptyProfileForm: ProfileForm = {
  name: "",
  clinic: "",
  specialty: "",
  price: "",
  deposit: { ...emptyDeposit, mode: "none" },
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
  const priceOk = errors.price ? null : (price as number);
  const depositErr = depositError(f.deposit, priceOk);
  if (depositErr) errors.deposit = depositErr;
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
      ...depositValues(f.deposit),
      ...(clabe.ok ? { clabe: clabe.clabe } : {}),
      holder,
    },
  };
}

/** El perfil de GET /me (`depositPercent` puede faltar en un servidor anterior). */
export interface SavedProfile {
  name: string;
  clinic: string;
  specialty?: string;
  priceMinor: number;
  depositMinor: number;
  depositPercent?: number;
  holder: string;
}

/** Perfil → formulario para editar. La CLABE va vacía (no se cambia). */
export function profileForm(p: SavedProfile): ProfileForm {
  return {
    name: p.name,
    clinic: p.clinic,
    specialty: p.specialty ?? "",
    price: pesosInput(p.priceMinor),
    deposit: choiceFromProfile(p),
    clabe: "",
    holder: p.holder,
  };
}

/** El cuerpo de PATCH /me: solo lo que cambió (vacío si nada). */
export function profilePatch(
  n: ProfileValues,
  p: SavedProfile,
): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  if (n.name !== p.name) body.name = n.name;
  if (n.clinic !== p.clinic) body.clinic = n.clinic;
  if ((n.specialty ?? "") !== (p.specialty ?? ""))
    body.specialty = n.specialty ?? null;
  if (n.priceMinor !== p.priceMinor) body.priceMinor = n.priceMinor;
  Object.assign(body, depositPatch(n, p));
  if (n.clabe) body.clabe = n.clabe;
  if (n.holder !== p.holder) body.holder = n.holder;
  return body;
}
