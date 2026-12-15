// Entrar con Google desde la app (D19 del backend). PKCE S256 (RFC 7636): el
// verificador vive solo en memoria durante el intento; no se guarda, no se
// registra y cada código se canjea una sola vez.
//
// Sin dependencias de React Native para poder probarse en Node: lo nativo
// (azar, SHA-256, navegador) entra por `GoogleLoginDeps`.
import { ApiError, errorMessage } from "../api/errors";

export const LOGIN_RETURN_URL = "encorto://login";

export type GoogleLoginError =
  | "no-vinculada"
  | "sin-verificar"
  | "vencido"
  | "error"
  | "limite";

export type LoginReturn =
  | { kind: "code"; code: string }
  | { kind: "error"; error: GoogleLoginError }
  | { kind: "invalid" };

export type GoogleLoginOutcome =
  | { kind: "ok" }
  /** La persona cerró el navegador: no es un error. */
  | { kind: "cancelled" }
  | { kind: "failed"; message: string }
  /** Ese regreso ya se atendió (o no hay intento en curso): no hacer nada. */
  | { kind: "ignored" };

const ERRORS: readonly string[] = [
  "no-vinculada",
  "sin-verificar",
  "vencido",
  "error",
  "limite",
];

export const LOGIN_MESSAGES: Record<GoogleLoginError, string> = {
  "no-vinculada":
    "Esa cuenta de Google no tiene acceso a En Corto. Prueba con otra cuenta.",
  "sin-verificar":
    "Google no ha verificado el correo de esa cuenta. Verifícalo o prueba con otra.",
  vencido: "Tardaste un poco y la entrada venció. Inténtalo de nuevo.",
  error: "No pudimos entrar con Google. Inténtalo de nuevo.",
  limite: "Hubo demasiados intentos. Espera unos minutos e inténtalo de nuevo.",
};

const BASE64URL =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

/** Base64url sin relleno (RFC 4648 §5). */
export function base64url(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const n =
      ((bytes[i] ?? 0) << 16) |
      ((bytes[i + 1] ?? 0) << 8) |
      (bytes[i + 2] ?? 0);
    out += BASE64URL[(n >> 18) & 63];
    out += BASE64URL[(n >> 12) & 63];
    if (i + 1 < bytes.length) out += BASE64URL[(n >> 6) & 63];
    if (i + 2 < bytes.length) out += BASE64URL[n & 63];
  }
  return out;
}

/** `challenge` = BASE64URL(SHA-256(ASCII(verifier))), 43 caracteres. */
export async function challengeFor(
  verifier: string,
  sha256: (data: string) => Promise<Uint8Array>,
): Promise<string> {
  return base64url(await sha256(verifier));
}

export function startUrl(origin: string, challenge: string): string {
  return `${origin}/login/start?client=app&challenge=${encodeURIComponent(challenge)}`;
}

function query(url: string): Record<string, string> {
  const out: Record<string, string> = {};
  const cut = url.indexOf("?");
  if (cut === -1) return out;
  for (const part of url
    .slice(cut + 1)
    .split("#")[0]
    ?.split("&") ?? []) {
    if (!part) continue;
    const eq = part.indexOf("=");
    try {
      out[decodeURIComponent(eq === -1 ? part : part.slice(0, eq))] =
        eq === -1 ? "" : decodeURIComponent(part.slice(eq + 1));
    } catch {
      // Parámetro mal escapado: se ignora.
    }
  }
  return out;
}

/** Lee `{code, error}` ya separados (p. ej. los params de la ruta). */
export function parseLoginParams(p: {
  code?: string;
  error?: string;
}): LoginReturn {
  if (p.error) {
    return {
      kind: "error",
      error: ERRORS.includes(p.error) ? (p.error as GoogleLoginError) : "error",
    };
  }
  if (p.code && /^[A-Za-z0-9_-]{43}$/.test(p.code))
    return { kind: "code", code: p.code };
  return { kind: "invalid" };
}

/** Lee la URL `encorto://login?...`; cualquier otra cosa es `invalid`. */
export function parseLoginReturn(url: string): LoginReturn {
  const ok =
    url === LOGIN_RETURN_URL ||
    url.startsWith(`${LOGIN_RETURN_URL}?`) ||
    url.startsWith(`${LOGIN_RETURN_URL}/?`) ||
    url.startsWith(`${LOGIN_RETURN_URL}#`);
  return ok ? parseLoginParams(query(url)) : { kind: "invalid" };
}

/** Mensaje para un fallo al canjear el código. */
export function exchangeMessage(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 401)
      return "La entrada venció o ya se usó. Toca «Entrar con Google» otra vez.";
    if (e.status === 400)
      return "No pudimos terminar la entrada. Inténtalo de nuevo.";
    if (e.status === 429)
      return e.retryAfter
        ? `Demasiados intentos. Espera ${e.retryAfter} s e inténtalo de nuevo.`
        : LOGIN_MESSAGES.limite;
    if (e.status === 501)
      return "Entrar con Google aún no está listo. Inténtalo más tarde.";
  }
  return errorMessage(e);
}

export const MSG_STALE =
  "Esa entrada ya no sirve. Toca «Entrar con Google» otra vez.";
const MSG_INVALID = "No pudimos terminar la entrada. Inténtalo de nuevo.";

export interface GoogleLoginDeps {
  randomBytes(n: number): Uint8Array;
  sha256(data: string): Promise<Uint8Array>;
  /** Abre el navegador del sistema; `url` es la de vuelta, o null si se cerró. */
  openAuth(url: string): Promise<string | null>;
  exchange(code: string, verifier: string): Promise<void>;
  origin: string;
}

export function createGoogleLogin(deps: GoogleLoginDeps) {
  /** Solo en memoria; se suelta al usarlo, así un código nunca se canjea dos veces. */
  let pending: string | null = null;
  /** Códigos ya atendidos: el mismo regreso puede llegar por dos vías. */
  const handled = new Set<string>();

  async function finish(r: LoginReturn): Promise<GoogleLoginOutcome> {
    if (r.kind === "error") {
      pending = null;
      return { kind: "failed", message: LOGIN_MESSAGES[r.error] };
    }
    const verifier = pending;
    if (r.kind === "invalid") {
      pending = null;
      return { kind: "failed", message: MSG_INVALID };
    }
    if (handled.has(r.code) || !verifier) return { kind: "ignored" };
    handled.add(r.code);
    pending = null;
    try {
      await deps.exchange(r.code, verifier);
      return { kind: "ok" };
    } catch (e) {
      return { kind: "failed", message: exchangeMessage(e) };
    }
  }

  return {
    async start(): Promise<GoogleLoginOutcome> {
      const verifier = base64url(deps.randomBytes(32));
      pending = verifier;
      const challenge = await challengeFor(verifier, deps.sha256);
      let back: string | null;
      try {
        back = await deps.openAuth(startUrl(deps.origin, challenge));
      } catch {
        pending = null;
        return { kind: "failed", message: LOGIN_MESSAGES.error };
      }
      if (back === null) {
        // Cerró el navegador. El verificador se queda en memoria: en Android el
        // enlace puede llegar después por Linking y todavía se puede canjear.
        return { kind: "cancelled" };
      }
      return finish(parseLoginReturn(back));
    },
    /**
     * Regreso por enlace (`encorto://login?...`) fuera de la sesión del
     * navegador: Android a veces la pierde, o la app arrancó con el enlace.
     * Sin intento en curso (arranque en frío) un código no se puede canjear.
     */
    async handleReturn(r: LoginReturn): Promise<GoogleLoginOutcome> {
      if (r.kind === "code" && !pending && !handled.has(r.code))
        return { kind: "failed", message: MSG_STALE };
      return finish(r);
    },
  };
}
