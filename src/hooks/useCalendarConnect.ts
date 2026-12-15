// Conectar el calendario con bearer (lib/connect.ts explica el flujo). El
// `binding` vive solo en memoria de esta app; nunca se guarda ni se registra.
import * as WebBrowser from "expo-web-browser";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, mockControls } from "../api/client";
import { call } from "../api/errors";
import {
  type ConnectOutcome,
  canComplete,
  connectErrorMessage,
  createBindingStore,
  MSG,
  outcomeForReturn,
  parseConnectReturn,
  RETURN_URL,
} from "../lib/connect";

const bindings = createBindingStore();

/**
 * Quién quiere saber que terminó una conexión: cualquier pantalla montada con
 * el calendario, no solo la que la empezó. En Android la vuelta de Google
 * también abre `encorto://conexion` en el router y la pantalla que empezó
 * puede haberse vuelto a montar mientras se canjeaba.
 */
const finished = new Set<() => void>();

export type DemoChoice = "autorizado" | "cancelado" | "vencido" | "cerrado";

export interface CalendarConnect {
  /** Hay algo en curso: pidiendo la URL, esperando al navegador o canjeando. */
  busy: boolean;
  phase: "idle" | "starting" | "browser" | "finishing";
  outcome: ConnectOutcome | null;
  /** Modo demo: en vez del navegador del sistema, elegir cómo regresa Google. */
  demoPending: boolean;
  demoChoose(choice: DemoChoice): void;
  start(provider: string): Promise<void>;
  dismissOutcome(): void;
}

export function useCalendarConnect(onConnected: () => void): CalendarConnect {
  const [phase, setPhase] = useState<CalendarConnect["phase"]>("idle");
  const [outcome, setOutcome] = useState<ConnectOutcome | null>(null);
  const [demoPending, setDemoPending] = useState(false);
  const demo = useRef<((c: DemoChoice) => void) | null>(null);
  const done = useRef(onConnected);
  done.current = onConnected;
  useEffect(() => {
    const l = () => done.current();
    finished.add(l);
    return () => {
      finished.delete(l);
    };
  }, []);
  useEffect(
    () => () => {
      // Al salir de la pantalla se suelta lo que quedaba a medias.
      demo.current?.("cerrado");
    },
    [],
  );

  /** Abre la autorización y devuelve la URL de vuelta, o null si se cerró. */
  const openAuth = useCallback(async (url: string): Promise<string | null> => {
    if (mockControls) {
      const choice = await new Promise<DemoChoice>((resolve) => {
        demo.current = resolve;
        setDemoPending(true);
      });
      demo.current = null;
      setDemoPending(false);
      return choice === "cerrado" ? null : mockControls.authorize(url, choice);
    }
    const r = await WebBrowser.openAuthSessionAsync(url, RETURN_URL);
    return r.type === "success" ? r.url : null;
  }, []);

  const start = useCallback(
    async (provider: string) => {
      setOutcome(null);
      setPhase("starting");
      try {
        const r = await call(
          api.POST("/connections/{provider}/connect", {
            params: { path: { provider: provider as "google-calendar" } },
            body: { return: "app" },
          }),
        );
        if (!r.binding || !r.expiresAt) {
          setOutcome({ kind: "failed", message: MSG.invalid });
          return;
        }
        bindings.set(provider, { binding: r.binding, expiresAt: r.expiresAt });
        setPhase("browser");
        const back = await openAuth(r.url);
        if (back === null) {
          // Cerró la ventana: puede que ya haya autorizado por otra vía.
          bindings.take(provider);
          setOutcome({ kind: "cancelled", message: MSG.closed });
          return;
        }
        const ret = parseConnectReturn(back);
        const stop = outcomeForReturn(ret);
        if (stop || ret.result !== "autorizado") {
          bindings.take(provider);
          setOutcome(stop ?? { kind: "failed", message: MSG.invalid });
          return;
        }
        const held = bindings.take(provider);
        if (!held) {
          setOutcome({ kind: "failed", message: MSG.noBinding });
          return;
        }
        if (!canComplete(held, Date.now(), Date.now())) {
          setOutcome({ kind: "expired", message: MSG.tooLate });
          return;
        }
        setPhase("finishing");
        try {
          await call(
            api.POST("/connections/{provider}/complete", {
              params: { path: { provider: provider as "google-calendar" } },
              body: {
                state: ret.state,
                ticket: ret.ticket,
                binding: held.binding,
              },
            }),
          );
          setOutcome({ kind: "connected" });
        } catch (e) {
          const status = (e as { status?: number }).status;
          if (status === 409) setOutcome({ kind: "already" });
          else if (status === 422)
            setOutcome({
              kind: "expired",
              message: connectErrorMessage("complete", e),
            });
          else
            setOutcome({
              kind: "failed",
              message: connectErrorMessage("complete", e),
            });
        }
        for (const l of finished) l();
      } catch (e) {
        setOutcome({
          kind: "failed",
          message: connectErrorMessage("connect", e),
        });
      } finally {
        setPhase("idle");
      }
    },
    [openAuth],
  );

  return {
    busy: phase !== "idle",
    phase,
    outcome,
    demoPending,
    demoChoose: (c) => demo.current?.(c),
    start,
    dismissOutcome: () => setOutcome(null),
  };
}
