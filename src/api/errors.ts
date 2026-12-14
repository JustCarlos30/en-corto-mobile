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

const FALLBACK: Partial<Record<number, string>> = {
  401: "Tu sesión terminó. Vuelve a entrar.",
  404: "No lo encontramos.",
  409: "Esto cambió mientras tanto. Actualiza e intenta otra vez.",
  429: "Demasiados intentos. Espera un momento.",
  503: "El servicio no está disponible por ahora.",
};

type Result<T> = { data?: T; error?: unknown; response: Response };

/** Convierte el resultado de openapi-fetch en el dato o un ApiError. */
export async function call<T>(promise: Promise<Result<T>>): Promise<T> {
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
  if (response.ok) return data as T;
  const body = (error ?? {}) as {
    error?: { code?: ErrorCode; message?: string };
  };
  const retry = Number(response.headers.get("retry-after"));
  throw new ApiError(
    body.error?.code ?? "unavailable",
    body.error?.message ??
      FALLBACK[response.status] ??
      "Algo salió mal. Intenta otra vez.",
    response.status,
    Number.isFinite(retry) && retry > 0 ? retry : undefined,
  );
}

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  return "Algo salió mal. Intenta otra vez.";
}
