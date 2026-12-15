// Conectar el calendario desde la app (DECISIONS D8). Flujo con bearer:
//
// 1. POST /connections/{provider}/connect {return:"app"} → {url, binding, expiresAt}.
//    `binding` es un secreto: solo en memoria, nunca en la URL, en logs ni en disco.
// 2. WebBrowser.openAuthSessionAsync(url, "encorto://conexion").
// 3. La vuelta fija: encorto://conexion?conexion=autorizado|cancelado|vencido
//    &proveedor=google-calendar[&state=…&ticket=…] (state y ticket solo con
//    `autorizado`).
// 4. POST /connections/{provider}/complete {state, ticket, binding} desde la
//    misma sesión, dentro de 5 min de la vuelta.
//
// Aquí solo hay lógica pura (lectura de la vuelta, vigencias, mensajes).
import { ApiError } from "../api/errors";

export const RETURN_URL = "encorto://conexion";
/** Cuánto vale la solicitud desde `connect` (10 min). */
export const REQUEST_MS = 10 * 60_000;
/** Cuánto hay para llamar a `complete` desde que Google regresó (5 min). */
export const COMPLETE_MS = 5 * 60_000;

export type ConnectReturn =
  | { result: "autorizado"; provider: string; state: string; ticket: string }
  | { result: "cancelado" | "vencido"; provider: string }
  | { result: "invalido" };

const TOKEN = /^[A-Za-z0-9_-]{43}$/;

function query(url: string): Record<string, string> | null {
  const cut = url.indexOf("?");
  if (cut === -1) return null;
  const out: Record<string, string> = {};
  for (const part of url
    .slice(cut + 1)
    .split("#")[0]
    ?.split("&") ?? []) {
    if (!part) continue;
    const eq = part.indexOf("=");
    const k = eq === -1 ? part : part.slice(0, eq);
    const v = eq === -1 ? "" : part.slice(eq + 1);
    try {
      out[decodeURIComponent(k)] = decodeURIComponent(v.replace(/\+/g, " "));
    } catch {
      return null;
    }
  }
  return out;
}

/** Lee la URL de vuelta. Cualquier cosa que no sea la vuelta fija es `invalido`. */
export function parseConnectReturn(url: string): ConnectReturn {
  if (!url.startsWith(`${RETURN_URL}?`) && !url.startsWith(`${RETURN_URL}/?`))
    return { result: "invalido" };
  const q = query(url);
  if (!q) return { result: "invalido" };
  const provider = q.proveedor ?? "";
  if (!provider) return { result: "invalido" };
  if (q.conexion === "cancelado" || q.conexion === "vencido")
    return { result: q.conexion, provider };
  if (q.conexion === "autorizado") {
    const { state, ticket } = q;
    if (!state || !ticket || !TOKEN.test(state) || !TOKEN.test(ticket))
      return { result: "invalido" };
    return { result: "autorizado", provider, state, ticket };
  }
  return { result: "invalido" };
}

export interface Binding {
  binding: string;
  /** ISO: vence la solicitud (10 min). */
  expiresAt: string;
}

/**
 * El `binding` de cada proveedor, solo en memoria. `take` lo entrega una vez y
 * lo borra: un `complete` por solicitud.
 */
export function createBindingStore() {
  const held = new Map<string, Binding>();
  return {
    set(provider: string, b: Binding) {
      held.set(provider, b);
    },
    take(provider: string): Binding | null {
      const b = held.get(provider) ?? null;
      held.delete(provider);
      return b;
    },
    has: (provider: string) => held.has(provider),
    clear: () => held.clear(),
  };
}

export type ConnectOutcome =
  | { kind: "connected" }
  | { kind: "already" }
  | { kind: "cancelled"; message: string }
  | { kind: "expired"; message: string }
  | { kind: "failed"; message: string };

export const MSG = {
  cancelled: "No autorizaste el calendario. Puedes intentarlo cuando quieras.",
  closed: "Cerraste la ventana antes de terminar. No se conectó nada.",
  expired:
    "La autorización venció o ya se había usado. Vuelve a intentarlo desde el principio.",
  invalid:
    "No entendí la respuesta de Google. Vuelve a intentarlo; no se conectó nada.",
  noBinding:
    "Perdimos el hilo de esta conexión (la app se reinició). Vuelve a empezar.",
  tooLate: "Pasaron más de 5 minutos desde que autorizaste. Vuelve a empezar.",
  unavailable: "No disponible por ahora. Reintenta en un momento.",
} as const;

/** Mensaje de un error de `connect` o `complete`, específico por código. */
export function connectErrorMessage(
  phase: "connect" | "complete",
  e: unknown,
): string {
  if (!(e instanceof ApiError))
    return "Algo salió mal al conectar. Intenta otra vez.";
  if (e.code === "network" || e.status === 0)
    return "Sin conexión con En Corto. Revisa tu internet e intenta otra vez.";
  switch (e.status) {
    case 400:
      return phase === "connect"
        ? "No pude empezar la conexión. Actualiza la app e intenta otra vez."
        : "La respuesta de Google llegó incompleta. Vuelve a intentarlo.";
    case 401:
      return "Tu sesión terminó. Vuelve a entrar y conecta el calendario otra vez.";
    case 404:
      return "Esa conexión no existe.";
    case 409:
      return "Tu calendario ya está conectado.";
    case 422:
      return MSG.expired;
    case 501:
      return "Este servidor todavía no tiene conexiones de calendario. Prueba más tarde.";
    case 503:
      return phase === "complete"
        ? "Google no confirmó la conexión. Vuelve a empezar."
        : MSG.unavailable;
    default:
      return e.message;
  }
}

/** Resultado de la vuelta del navegador que no necesita llamar a `complete`. */
export function outcomeForReturn(
  ret: ConnectReturn,
): Extract<
  ConnectOutcome,
  { kind: "cancelled" | "expired" | "failed" }
> | null {
  switch (ret.result) {
    case "cancelado":
      return { kind: "cancelled", message: MSG.cancelled };
    case "vencido":
      return { kind: "expired", message: MSG.expired };
    case "invalido":
      return { kind: "failed", message: MSG.invalid };
    default:
      return null;
  }
}

/** ¿Todavía se puede llamar a `complete` con lo que regresó Google? */
export function canComplete(
  b: Binding,
  returnedAt: number,
  now: number,
): boolean {
  return (
    now - returnedAt <= COMPLETE_MS &&
    Date.parse(b.expiresAt) + COMPLETE_MS > now
  );
}
