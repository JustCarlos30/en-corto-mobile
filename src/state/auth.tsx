import * as Crypto from "expo-crypto";
import * as Device from "expo-device";
import * as WebBrowser from "expo-web-browser";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { api, mockControls, session } from "../api/client";
import { API_ORIGIN } from "../api/config";
import { call } from "../api/errors";
import type { SessionState } from "../api/session";
import {
  createGoogleLogin,
  type GoogleLoginError,
  type GoogleLoginOutcome,
  LOGIN_RETURN_URL,
  type LoginReturn,
} from "../lib/google-login";
import {
  type AuthMethods,
  createPasswordLogin,
  loadAuthMethods,
  type PasswordLoginOutcome,
} from "../lib/password-login";

export type AuthStatus = "booting" | "anonymous" | "signup" | "operator";

interface AuthValue {
  status: AuthStatus;
  /** Por qué se cerró la sesión (para explicarlo en el login). */
  endedBy?: "expired" | "logout";
  /** Abre Google en el navegador del sistema. En demo no hay navegador: `demo` elige el resultado. */
  signInWithGoogle(
    demo?: "operator" | "signup" | GoogleLoginError,
  ): Promise<GoogleLoginOutcome>;
  /** El regreso `encorto://login?...` llegó por un enlace y no por el navegador. */
  handleLoginReturn(r: LoginReturn): Promise<GoogleLoginOutcome>;
  /** Formas de entrar que ofrece el servidor (solo Google hasta saberlo). */
  methods: AuthMethods;
  /** Entrar con correo y contraseña (cuentas de prueba). */
  signInWithPassword(
    email: string,
    password: string,
  ): Promise<PasswordLoginOutcome>;
  /** Tras confirmar el alta: rota el par para recibir el alcance `operator`. */
  refreshScope(): Promise<void>;
  logout(): Promise<void>;
}

let demoChoice: "operator" | "signup" | GoogleLoginError = "operator";

const googleLogin = createGoogleLogin({
  origin: API_ORIGIN,
  randomBytes: (n) => Crypto.getRandomBytes(n),
  async sha256(data) {
    const bytes = new Uint8Array(data.length);
    for (let i = 0; i < data.length; i++) bytes[i] = data.charCodeAt(i) & 0x7f;
    return new Uint8Array(
      await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, bytes),
    );
  },
  async openAuth(url) {
    // Demo (también en web): sin navegador; la API simulada responde como Google.
    // El Entrar con Google real en web queda fuera de alcance.
    if (mockControls) return mockControls.googleReturn(demoChoice);
    const r = await WebBrowser.openAuthSessionAsync(url, LOGIN_RETURN_URL);
    return r.type === "success" ? r.url : null;
  },
  async exchange(code, verifier) {
    const label = deviceLabel();
    const pair = await call(
      api.POST("/auth/google/exchange", {
        body: { code, verifier, ...(label ? { deviceLabel: label } : {}) },
      }),
    );
    await session.accept(pair);
    // El layout cambia de pantalla según el alcance (signup u operator).
  },
});

function deviceLabel(): string {
  return [Device.manufacturer, Device.modelName]
    .filter(Boolean)
    .join(" ")
    .slice(0, 60);
}

const passwordLogin = createPasswordLogin({
  deviceLabel,
  post: (body) => call(api.POST("/auth/password", { body })),
  accept: (pair) => session.accept(pair),
});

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

  const [methods, setMethods] = useState<AuthMethods>({
    google: true,
    password: false,
  });
  // Se pregunta al llegar al login (y otra vez si se cierra la sesión), para
  // recuperarse de un arranque sin red.
  const anonymous = state.status === "anonymous";
  useEffect(() => {
    if (!anonymous) return;
    let live = true;
    void loadAuthMethods(() => call(api.GET("/auth/methods"))).then((m) => {
      if (live) setMethods(m);
    });
    return () => {
      live = false;
    };
  }, [anonymous]);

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
      methods,
      signInWithPassword: (email, password) =>
        passwordLogin.signIn(email, password),
      signInWithGoogle(demo = "operator") {
        demoChoice = demo;
        return googleLogin.start();
      },
      handleLoginReturn: (r) => googleLogin.handleReturn(r),
      async refreshScope() {
        await session.refresh();
      },
      async logout() {
        await session.logout();
      },
    }),
    [state, methods],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const v = useContext(AuthContext);
  if (!v) throw new Error("useAuth fuera de AuthProvider");
  return v;
}
