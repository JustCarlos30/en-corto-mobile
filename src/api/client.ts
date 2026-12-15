// Punto único de acceso a la API: sesión, cliente tipado y flujo de eventos.
// En modo demo, el transporte es la API simulada (mock/server.ts); todo lo
// demás (refresh con rotación, reintentos, SSE) corre igual que en real.
import { fetch as expoFetch } from "expo/fetch";
import createClient from "openapi-fetch";
import { API_BASE, API_MOCK } from "./config";
import { createMockServer } from "./mock/server";
import { createSession } from "./session";
import type { SoulPaths } from "./soul";
import type { SseFetch } from "./sse";
import { createRefreshStorage } from "./storage";
import type { paths } from "./types";

const mock = API_MOCK
  ? createMockServer({ baseUrl: API_BASE, patientScenario: true })
  : null;

export const session = createSession({
  baseUrl: API_BASE,
  fetch: mock ? mock.fetch : (request) => globalThis.fetch(request),
  storage: createRefreshStorage(),
});

export const api = createClient<paths & SoulPaths>({
  baseUrl: API_BASE,
  fetch: session.authFetch,
});

export const EVENTS_URL = `${API_BASE}/events`;

/** fetch con cuerpo en streaming para SSE (expo/fetch en nativo y web). */
export const sseFetch: SseFetch = mock
  ? mock.sseFetch
  : (url, init) =>
      expoFetch(url, { headers: init.headers, signal: init.signal });

/** Modo demo: pushes que «manda el worker» simulado; null fuera de la demo. */
export const mockPushes = mock ? mock.onPush : null;

/**
 * Modo demo: lo que en real hacen Google y el navegador del sistema, y el
 * apagón del servidor. Null fuera de la demo.
 */
export const mockControls = mock
  ? {
      /** `url` de connect + resultado elegido → la URL de vuelta `encorto://conexion?…`. */
      authorize: mock.authorize,
      /** `encorto://login?…` con que vuelve «Entrar con Google» en la demo. */
      googleReturn: mock.googleReturn,
      setUnavailable: mock.setUnavailable,
    }
  : null;

export { API_MOCK };
