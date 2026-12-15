// «Entrar con correo» (correo y contraseña, para cuentas de prueba). Google
// sigue siendo la forma principal: esto solo aparece si el servidor lo ofrece
// (`GET /auth/methods`). La contraseña no se registra ni se guarda: pasa por
// aquí hacia la API y se suelta.
//
// Sin dependencias de React Native para poder probarse en Node.
import { ApiError } from "../api/errors";
import type { TokenPair } from "../api/types";

export interface AuthMethods {
  google: boolean;
  password: boolean;
}

/**
 * Formas de entrar. Si la petición falla o el servidor es viejo (404), no hay
 * entrada con correo: solo se muestra Google.
 */
export async function loadAuthMethods(
  load: () => Promise<{ google?: unknown; password?: unknown } | undefined>,
): Promise<AuthMethods> {
  try {
    const r = await load();
    return { google: true, password: r?.password === true };
  } catch {
    return { google: true, password: false };
  }
}

export const PASSWORD_MESSAGES = {
  incomplete: "Escribe tu correo y tu contraseña.",
  invalid: "Correo o contraseña incorrectos.",
  limit: "Demasiados intentos. Espera un momento.",
  other: "No se pudo entrar. Revisa tu conexión.",
} as const;

/** Mensaje para un fallo de `POST /auth/password`. */
export function passwordErrorMessage(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 401) return PASSWORD_MESSAGES.invalid;
    if (e.status === 429) return PASSWORD_MESSAGES.limit;
  }
  return PASSWORD_MESSAGES.other;
}

export type PasswordLoginOutcome =
  | { kind: "ok"; scope: TokenPair["scope"] }
  | { kind: "failed"; message: string };

export interface PasswordLoginDeps {
  post(body: {
    email: string;
    password: string;
    deviceLabel?: string;
  }): Promise<TokenPair>;
  /** Guarda los tokens; el layout cambia de pantalla según el alcance. */
  accept(pair: TokenPair): Promise<void>;
  deviceLabel(): string;
}

export function createPasswordLogin(deps: PasswordLoginDeps) {
  return {
    async signIn(
      email: string,
      password: string,
    ): Promise<PasswordLoginOutcome> {
      const mail = email.trim();
      if (!mail || !password)
        return { kind: "failed", message: PASSWORD_MESSAGES.incomplete };
      const label = deps.deviceLabel();
      let pair: TokenPair;
      try {
        pair = await deps.post({
          email: mail,
          password,
          ...(label ? { deviceLabel: label } : {}),
        });
        await deps.accept(pair);
      } catch (e) {
        return { kind: "failed", message: passwordErrorMessage(e) };
      }
      return { kind: "ok", scope: pair.scope };
    },
  };
}
