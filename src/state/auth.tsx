import * as Device from "expo-device";
import {
  type ReactNode,
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { api, session } from "../api/client";
import { call } from "../api/errors";
import type { SessionState } from "../api/session";

export type AuthStatus = "booting" | "anonymous" | "signup" | "operator";

interface AuthValue {
  status: AuthStatus;
  /** Por qué se cerró la sesión (para explicarlo en el login). */
  endedBy?: "expired" | "logout";
  requestCode(
    phone: string,
  ): Promise<{ resendAfterSeconds: number; testCode?: string }>;
  verifyCode(phone: string, code: string): Promise<void>;
  /** Tras confirmar el alta: rota el par para recibir el alcance `operator`. */
  refreshScope(): Promise<void>;
  logout(): Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

function toStatus(s: SessionState): AuthStatus {
  return s.status === "anonymous" ? "anonymous" : s.scope;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{
    status: AuthStatus;
    endedBy?: "expired" | "logout";
  }>({
    status: "booting",
  });

  useEffect(() => {
    const off = session.subscribe((s) =>
      setState({
        status: toStatus(s),
        endedBy: s.status === "anonymous" ? s.reason : undefined,
      }),
    );
    session
      .restore()
      .then((s) => setState({ status: toStatus(s) }))
      // Sin red al abrir: se muestra el login; el refresh guardado sigue ahí.
      .catch(() => setState({ status: "anonymous" }));
    return () => {
      off();
    };
  }, []);

  const value = useMemo<AuthValue>(
    () => ({
      ...state,
      async requestCode(phone) {
        return call(api.POST("/auth/otp", { body: { phone } }));
      },
      async verifyCode(phone, code) {
        const label = [Device.manufacturer, Device.modelName]
          .filter(Boolean)
          .join(" ")
          .slice(0, 60);
        const pair = await call(
          api.POST("/auth/otp/verify", {
            body: { phone, code, ...(label ? { deviceLabel: label } : {}) },
          }),
        );
        await session.accept(pair);
      },
      async refreshScope() {
        await session.refresh();
      },
      async logout() {
        await session.logout();
      },
    }),
    [state],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const v = useContext(AuthContext);
  if (!v) throw new Error("useAuth fuera de AuthProvider");
  return v;
}
