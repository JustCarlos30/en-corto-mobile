// Paletas de la app. La oscura sale de en-corto-landing (src/styles/landing.css,
// :root); la clara es su espejo: mismo lima de marca como relleno, y un verde
// oliva para cuando el acento es texto (el lima sobre blanco no se lee).
//
// `colors` es un objeto vivo: `applyScheme` le copia la paleta elegida. Los
// estilos se arman con `themed(() => StyleSheet.create(...))`, que se vuelve a
// calcular cuando cambia la paleta; el árbol se vuelve a montar con el tema
// (ver state/theme.tsx), así que nada se queda con colores viejos.

export interface Palette {
  bg: string;
  surface: string;
  /** Superficie un poco más marcada (chips, burbujas propias en claro). */
  surface2: string;
  line: string;
  ink: string;
  ink2: string;
  /** Texto chico secundario: pasa AA sobre `bg` y `surface` en los dos temas. */
  ink3: string;
  /** Lima de marca: relleno de la acción principal y de «¡Ya cayó!». */
  accent: string;
  /** Texto sobre `accent`. */
  accentInk: string;
  /** El acento cuando es texto o ícono sobre el fondo. */
  accentText: string;
  /** Fondo suave con el tono del acento (quién está trabajando). */
  accentSoft: string;
  /** Solo para errores y acciones que no se deshacen (no está en la landing). */
  danger: string;
}

export type Scheme = "dark" | "light";

export const PALETTES: Record<Scheme, Palette> = {
  dark: {
    bg: "#0e0f0c",
    surface: "#1b1d15",
    surface2: "#23261c",
    line: "#2a2d22",
    ink: "#f2f3ec",
    ink2: "#a9ac9e",
    // Pasa AA (5.1:1) sobre `surface` también para texto chico.
    ink3: "#8c8f80",
    accent: "#c8f135",
    accentInk: "#0e0f0c",
    accentText: "#c8f135",
    accentSoft: "#222910",
    danger: "#ff8a7a",
  },
  light: {
    bg: "#f4f5ee",
    surface: "#ffffff",
    surface2: "#e9ecdf",
    line: "#d9dccd",
    ink: "#14160f",
    ink2: "#45483c",
    ink3: "#5d6053",
    accent: "#c8f135",
    accentInk: "#0e0f0c",
    accentText: "#4a6300",
    accentSoft: "#eef7cf",
    danger: "#b3261e",
  },
};

/** La paleta en uso. Se lee al pintar; no guardarla en constantes de módulo. */
export const colors: Palette = { ...PALETTES.dark };

let current: Scheme = "dark";
let version = 0;

export function currentScheme(): Scheme {
  return current;
}

/** Cambia la paleta en uso. Devuelve true si cambió. */
export function applyScheme(scheme: Scheme): boolean {
  if (scheme === current) return false;
  Object.assign(colors, PALETTES[scheme]);
  current = scheme;
  version++;
  return true;
}

/**
 * Estilos que dependen de la paleta. `make` se llama la primera vez que se lee
 * un estilo y otra vez solo si cambió la paleta. Se usa igual que el objeto de
 * `StyleSheet.create`: `s.title`.
 */
export function themed<T extends object>(make: () => T): T {
  let cache: T | null = null;
  let at = -1;
  const get = (): T => {
    if (cache === null || at !== version) {
      cache = make();
      at = version;
    }
    return cache;
  };
  return new Proxy({} as T, {
    get: (_, key) => Reflect.get(get(), key),
    has: (_, key) => Reflect.has(get(), key),
    ownKeys: () => Reflect.ownKeys(get()),
    getOwnPropertyDescriptor: (_, key) => {
      const d = Reflect.getOwnPropertyDescriptor(get(), key);
      return d ? { ...d, configurable: true } : undefined;
    },
  });
}

export const radius = { surface: 16, bubble: 9, pill: 999 } as const;
