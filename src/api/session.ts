// Sesión de la app: access token en memoria, refresh token en almacenamiento
// seguro (expo-secure-store). El refresh rota en cada uso (DECISIONS D1): si el
// servidor lo rechaza (ya canjeado o revocado) se borra todo y se vuelve a
// pedir el código.
//
// No depende de React Native para poder probarse en Node.
import type { Scope, TokenPair } from "./types";

export type Transport = (request: Request) => Promise<Response>;

export interface RefreshStorage {
  get(): Promise<string | null>;
  set(token: string): Promise<void>;
  clear(): Promise<void>;
}

export type SessionState =
  | { status: "anonymous"; reason?: "expired" | "logout" }
  | { status: "authenticated"; scope: Scope };

export interface SessionOptions {
  /** URL base que incluye /v1, sin diagonal final. */
  baseUrl: string;
  fetch: Transport;
  storage: RefreshStorage;
  now?: () => number;
}

/** Margen para renovar el access antes de que venza. */
const SKEW_MS = 30_000;

/** Rutas que no llevan bearer (y nunca disparan un refresh). */
const PUBLIC_PATHS = ["/auth/otp", "/auth/otp/verify", "/auth/refresh"];

export class RefreshUnavailableError extends Error {
  constructor(readonly status: number | null) {
    super("No se pudo renovar la sesión por ahora.");
  }
}

export function createSession(opts: SessionOptions) {
  const now = opts.now ?? Date.now;
  let access: { token: string; expiresAt: number } | null = null;
  let state: SessionState = { status: "anonymous" };
  let inflight: Promise<boolean> | null = null;
  const listeners = new Set<(s: SessionState) => void>();

  function emit(next: SessionState) {
    state = next;
    for (const l of listeners) l(next);
  }

  function isPublic(url: string): boolean {
    const path = url.slice(opts.baseUrl.length).split("?")[0] ?? "";
    return PUBLIC_PATHS.includes(path);
  }

  async function accept(pair: TokenPair): Promise<void> {
    access = {
      token: pair.accessToken,
      expiresAt: new Date(pair.accessExpiresAt).getTime(),
    };
    await opts.storage.set(pair.refreshToken);
    emit({ status: "authenticated", scope: pair.scope });
  }

  async function end(reason: "expired" | "logout"): Promise<void> {
    access = null;
    await opts.storage.clear();
    emit({ status: "anonymous", reason });
  }

  async function doRefresh(): Promise<boolean> {
    const refreshToken = await opts.storage.get();
    if (!refreshToken) {
      if (state.status === "authenticated") await end("expired");
      return false;
    }
    let res: Response;
    try {
      res = await opts.fetch(
        new Request(`${opts.baseUrl}/auth/refresh`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ refreshToken }),
        }),
      );
    } catch {
      // Sin red: la sesión sigue; se reintenta en la siguiente petición.
      throw new RefreshUnavailableError(null);
    }
    if (res.ok) {
      await accept((await res.json()) as TokenPair);
      return true;
    }
    if (res.status === 401) {
      // Refresh vencido, revocado o reutilizado: el servidor ya revocó la familia.
      await end("expired");
      return false;
    }
    // 429 o 5xx: no es motivo para cerrar la sesión.
    throw new RefreshUnavailableError(res.status);
  }

  /** Rota el par. Una sola petición aunque la pidan varios a la vez. */
  function refresh(): Promise<boolean> {
    if (!inflight) {
      inflight = doRefresh().finally(() => {
        inflight = null;
      });
    }
    return inflight;
  }

  async function getAccessToken(): Promise<string | null> {
    if (access && access.expiresAt - SKEW_MS > now()) return access.token;
    if (await refresh()) return access?.token ?? null;
    return null;
  }

  function withBearer(request: Request, token: string): Request {
    request.headers.set("authorization", `Bearer ${token}`);
    return request;
  }

  /** `fetch` para openapi-fetch: pone el bearer y reintenta una vez tras un 401. */
  async function authFetch(request: Request): Promise<Response> {
    if (isPublic(request.url)) return opts.fetch(request);
    const retry = request.clone();
    const token = await getAccessToken();
    if (!token) return opts.fetch(request);
    const first = await opts.fetch(withBearer(request, token));
    if (first.status !== 401) return first;
    // El access ya no sirve (revocado o vencido antes de tiempo): una rotación y
    // un reintento. Si el refresh también falla, end() ya mandó a login.
    access = null;
    if (!(await refresh()) || !access) return first;
    return opts.fetch(withBearer(retry, (access as { token: string }).token));
  }

  return {
    authFetch,
    getAccessToken,
    refresh,
    accept,
    getState: () => state,
    subscribe(listener: (s: SessionState) => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    /** Al abrir la app: si hay refresh guardado, rota para saber el alcance. */
    async restore(): Promise<SessionState> {
      if (!(await opts.storage.get())) return state;
      await refresh();
      return state;
    },
    /** Avisa al servidor (si se puede) y borra todo localmente. */
    async logout(): Promise<void> {
      const token = access && access.expiresAt > now() ? access.token : null;
      if (token) {
        try {
          await opts.fetch(
            withBearer(
              new Request(`${opts.baseUrl}/auth/logout`, { method: "POST" }),
              token,
            ),
          );
        } catch {
          // Sin red: igual se borra la sesión local.
        }
      }
      await end("logout");
    },
  };
}

export type SessionClient = ReturnType<typeof createSession>;
