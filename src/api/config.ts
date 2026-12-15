// Configuración de la API. Se define en .env (ver .env.example).
// Expo solo incrusta `process.env.EXPO_PUBLIC_*` con acceso directo.
const url = process.env.EXPO_PUBLIC_API_URL;
const mock = process.env.EXPO_PUBLIC_API_MOCK;

/** Modo demo: API simulada dentro de la app. Por omisión si no hay URL. */
export const API_MOCK = mock === "1" || (!url && mock !== "0");

export const API_URL = (url ?? "http://localhost:3000").replace(/\/+$/, "");

/** URL base con /v1 (en modo demo, un origen ficticio que atiende el mock). */
export const API_BASE = API_MOCK
  ? "https://demo.en-corto.invalid/v1"
  : `${API_URL}/v1`;

/** Origen de la API: `/login/start` vive en la raíz, no bajo /v1. */
export const API_ORIGIN = API_MOCK
  ? "https://demo.en-corto.invalid"
  : new URL(API_URL).origin;
