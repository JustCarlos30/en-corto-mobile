// Apariencia: la preferencia de tema y cómo se resuelve. Lógica pura (se prueba
// en Node); el estado y el guardado en el teléfono viven en state/theme.tsx.
import type { Scheme } from "../theme/tokens";

export type ThemePref = "dark" | "light" | "system";

export const THEME_PREFS: { value: ThemePref; label: string; help: string }[] =
  [
    { value: "system", label: "El del sistema", help: "Sigue a tu teléfono." },
    {
      value: "dark",
      label: "Oscuro",
      help: "El de siempre: lima sobre negro.",
    },
    { value: "light", label: "Claro", help: "Fondo claro, mismo lima." },
  ];

export const DEFAULT_THEME_PREF: ThemePref = "system";

/** Lo guardado en el teléfono → preferencia válida (lo desconocido, al sistema). */
export function parseThemePref(raw: unknown): ThemePref {
  return raw === "dark" || raw === "light" || raw === "system"
    ? raw
    : DEFAULT_THEME_PREF;
}

/**
 * La paleta que se pinta. Si el sistema no dice (web vieja, Android sin dato),
 * se queda en oscuro: es la cara de la marca.
 */
export function resolveScheme(
  pref: ThemePref,
  system: "dark" | "light" | null | undefined | string,
): Scheme {
  if (pref === "dark" || pref === "light") return pref;
  return system === "light" ? "light" : "dark";
}
