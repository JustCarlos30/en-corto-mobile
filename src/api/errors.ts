import type { ErrorCode } from "./types";

/** Error de la API con `code` estable y `message` apto para mostrar. */
export class ApiError extends Error {
  constructor(
    readonly code: ErrorCode | "network",
    message: string,
    readonly status: number,
    readonly retryAfter?: number,
  ) {
    super(message);
  }
}

/** Texto de «no disponible por ahora»: el api respondió 503 `unavailable`. */
export const UNAVAILABLE_MESSAGE =
  "No disponible por ahora. Reintenta en un momento.";

export function isUnavailableMessage(message: string): boolean {
  return message === UNAVAILABLE_MESSAGE;
}

const FALLBACK: Partial<Record<number, string>> = {
  401: "Tu sesión terminó. Vuelve a entrar.",
  404: "No lo encontramos.",
  409: "Esto cambió mientras tanto. Actualiza e intenta otra vez.",
  429: "Demasiados intentos. Espera un momento.",
  503: UNAVAILABLE_MESSAGE,
};

type Result<T> = { data?: T; error?: unknown; response: Response };

/** Convierte el resultado de openapi-fetch en el dato o un ApiError. */
export async function call<T>(promise: Promise<Result<T>>): Promise<T> {
  return (await callWithStatus(promise)).data;
}

/** Como `call`, pero conserva el código (p. ej. 202 = en cola en el worker). */
export async function callWithStatus<T>(
  promise: Promise<Result<T>>,
): Promise<{ data: T; status: number }> {
  let result: Result<T>;
  try {
    result = await promise;
  } catch {
    throw new ApiError(
      "network",
      "Sin conexión con En Corto. Revisa tu internet.",
      0,
    );
  }
  const { data, error, response } = result;
  if (response.ok) return { data: data as T, status: response.status };
  const body = (error ?? {}) as {
    error?: { code?: ErrorCode; message?: string };
  };
  const retry = Number(response.headers.get("retry-after"));
  // Cualquier ruta puede responder 503 `unavailable` con Retry-After: no es un
  // error de la app, así que siempre se dice igual y con calma.
  const unavailable = response.status === 503;
  throw new ApiError(
    unavailable ? "unavailable" : (body.error?.code ?? "unavailable"),
    unavailable
      ? UNAVAILABLE_MESSAGE
      : (body.error?.message ??
          FALLBACK[response.status] ??
          "Algo salió mal. Intenta otra vez."),
    response.status,
    Number.isFinite(retry) && retry > 0 ? retry : undefined,
  );
}

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  return "Algo salió mal. Intenta otra vez.";
}
