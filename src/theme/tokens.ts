// Tokens tomados de en-corto-landing (src/styles/landing.css, :root).
export const colors = {
  bg: "#0e0f0c",
  surface: "#1b1d15",
  line: "#2a2d22",
  ink: "#f2f3ec",
  ink2: "#a9ac9e",
  // Pasa AA (5.1:1) sobre `surface` también para texto chico.
  ink3: "#8c8f80",
  accent: "#c8f135",
  accentInk: "#0e0f0c",
  // Solo para errores y acciones que no se deshacen (no está en la landing).
  danger: "#ff8a7a",
} as const;

export const radius = { surface: 16, bubble: 9, pill: 999 } as const;
