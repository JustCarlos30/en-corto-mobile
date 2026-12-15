import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { API_MOCK } from "../api/config";
import {
  type GoogleLoginError,
  type GoogleLoginOutcome,
  parseLoginParams,
} from "../lib/google-login";
import { INTRO_KEY, shouldShowIntro } from "../lib/intro";
import { LOGIN_COPY } from "../lib/welcome-copy";
import { useAuth } from "../state/auth";
import { localStore } from "../state/local";
import { colors } from "../theme/tokens";
import { AgentAvatar } from "../ui/AgentAvatar";
import { KeyboardScreen } from "../ui/KeyboardScreen";
import { ErrorBox, ui } from "../ui/kit";
import { PasswordLoginForm } from "../ui/PasswordLoginForm";
import { DemoBanner } from "../ui/rows";
import { Text } from "../ui/Text";

/** Marca «G» dibujada aquí (sin imágenes externas). */
function GoogleMark() {
  return (
    <View style={s.mark} accessibilityElementsHidden>
      <Text style={s.markG}>G</Text>
    </View>
  );
}

export default function Login() {
  const {
    signInWithGoogle,
    signInWithPassword,
    handleLoginReturn,
    endedBy,
    methods,
  } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{
    code?: string;
    error?: string;
    entrar?: string;
  }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [withEmail, setWithEmail] = useState(false);

  const run = useCallback(async (p: Promise<GoogleLoginOutcome>) => {
    setBusy(true);
    const r = await p;
    if (r.kind === "failed") setError(r.message);
    // `ok`: el layout cambia de pantalla según el alcance (signup u operator).
    // `cancelled` e `ignored`: sin mensaje; cerrar el navegador no es un error.
    if (r.kind !== "ok") setBusy(false);
  }, []);

  // Regreso por enlace `encorto://login?...` (arranque en frío, o Android sin
  // la sesión del navegador). Los params se limpian para no atenderlos dos veces.
  const { code, error: errorParam } = params;
  useEffect(() => {
    if (!code && !errorParam) return;
    router.setParams({ code: undefined, error: undefined });
    setError(null);
    run(handleLoginReturn(parseLoginParams({ code, error: errorParam })));
  }, [code, errorParam, handleLoginReturn, router, run]);

  // Entrar con correo: mientras dura, ningún otro botón de entrada responde.
  const submitPassword = useCallback(
    async (email: string, password: string) => {
      setError(null);
      setBusy(true);
      const r = await signInWithPassword(email, password);
      // `ok`: el layout cambia de pantalla según el alcance (signup u operator).
      if (r.kind !== "ok") setBusy(false);
      return r;
    },
    [signInWithPassword],
  );

  const start = (demo?: "operator" | "signup" | GoogleLoginError) => {
    setError(null);
    run(signInWithGoogle(demo));
  };

  // La primera vez se presenta En Corto antes del botón de Google (salvo que
  // venga de regreso de Google con `code` o `error`).
  const returning = !!(code || errorParam);
  useEffect(() => {
    if (returning) return;
    void localStore.get(INTRO_KEY).then((seen) => {
      if (shouldShowIntro(seen)) router.replace("/intro");
    });
  }, [returning, router]);

  // «Entrar con Google» al final de la presentación: lo mismo que el botón.
  const auto = useRef(false);
  const { entrar } = params;
  // biome-ignore lint/correctness/useExhaustiveDependencies: solo al llegar de la presentación.
  useEffect(() => {
    if (entrar !== "1" || auto.current) return;
    auto.current = true;
    router.setParams({ entrar: undefined });
    start();
  }, [entrar]);

  return (
    <SafeAreaView style={ui.page}>
      <DemoBanner />
      <KeyboardScreen style={ui.grow}>
        <ScrollView
          contentContainerStyle={s.wrap}
          keyboardShouldPersistTaps="handled"
        >
          <View style={s.brandRow}>
            <AgentAvatar id="en-corto" size={56} />
            <View style={s.wordmark}>
              <Text style={s.brand}>En Corto</Text>
              <View style={s.dot} />
            </View>
          </View>

          <View style={s.hero}>
            <Text style={s.title} accessibilityRole="header">
              {LOGIN_COPY.title}
            </Text>
            <Text style={s.lead}>{LOGIN_COPY.lead}</Text>
          </View>

          {endedBy === "expired" && !error ? (
            <Text style={s.note} accessibilityLiveRegion="polite">
              Tu sesión terminó. Entra de nuevo con Google.
            </Text>
          ) : null}

          {error ? <ErrorBox message={error} /> : null}
          <Pressable
            onPress={() => start()}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel={LOGIN_COPY.cta}
            accessibilityState={{ disabled: busy, busy }}
            style={({ pressed }) => [
              s.cta,
              busy && s.ctaOff,
              pressed && !busy && s.ctaPressed,
            ]}
          >
            <GoogleMark />
            <Text style={s.ctaText}>{busy ? "Entrando…" : LOGIN_COPY.cta}</Text>
          </Pressable>
          <Text style={s.hint}>{LOGIN_COPY.hint}</Text>
          {methods.password ? (
            withEmail ? (
              <PasswordLoginForm busy={busy} onSubmit={submitPassword} />
            ) : (
              <Pressable
                onPress={() => setWithEmail(true)}
                disabled={busy}
                accessibilityRole="link"
                accessibilityLabel="Entrar con correo"
                style={({ pressed }) => [s.what, pressed && s.ctaPressed]}
              >
                <Text style={s.whatText}>Entrar con correo</Text>
              </Pressable>
            )
          ) : null}
          <Pressable
            onPress={() => router.push("/intro")}
            accessibilityRole="link"
            accessibilityLabel="¿Qué es En Corto? Ver la presentación"
            style={({ pressed }) => [s.what, pressed && s.ctaPressed]}
          >
            <Text style={s.whatText}>¿Qué es En Corto?</Text>
          </Pressable>

          {API_MOCK ? (
            <View style={s.demo}>
              <Text style={s.demoTitle}>Demo</Text>
              <DemoLink
                label="Ver el alta (cuenta nueva)"
                a11y="Demo: cuenta nueva"
                disabled={busy}
                onPress={() => start("signup")}
              />
              <DemoLink
                label="Ver un error (sin acceso)"
                a11y="Demo: cuenta sin acceso"
                disabled={busy}
                onPress={() => start("no-vinculada")}
              />
            </View>
          ) : null}
        </ScrollView>
      </KeyboardScreen>
    </SafeAreaView>
  );
}

function DemoLink({
  label,
  a11y,
  disabled,
  onPress,
}: {
  label: string;
  a11y: string;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      style={({ pressed }) => [s.demoLink, pressed && s.ctaPressed]}
    >
      <Text style={s.demoLinkText}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  wrap: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingTop: 40,
    paddingBottom: 32,
    width: "100%",
    maxWidth: 480,
    alignSelf: "center",
  },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  wordmark: { flexDirection: "row", alignItems: "flex-end" },
  brand: {
    color: colors.ink,
    fontSize: 26,
    fontWeight: "800",
    letterSpacing: -0.6,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: colors.accent,
    marginLeft: 4,
    marginBottom: 8,
  },
  hero: { marginTop: 56, marginBottom: 36, gap: 14 },
  title: {
    color: colors.ink,
    fontSize: 40,
    lineHeight: 44,
    fontWeight: "800",
    letterSpacing: -1.2,
  },
  lead: { color: colors.ink2, fontSize: 18, lineHeight: 26 },
  note: { color: colors.ink, fontSize: 15, marginBottom: 16 },
  cta: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    minHeight: 56,
    borderRadius: 999,
    backgroundColor: colors.accent,
    marginTop: 8,
  },
  ctaOff: { opacity: 0.6 },
  ctaPressed: { opacity: 0.85 },
  ctaText: { color: colors.accentInk, fontSize: 18, fontWeight: "700" },
  mark: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
  },
  markG: { color: "#4285f4", fontSize: 16, fontWeight: "800", lineHeight: 20 },
  hint: {
    color: colors.ink3,
    fontSize: 14,
    lineHeight: 20,
    marginTop: 14,
    textAlign: "center",
  },
  what: {
    minHeight: 44,
    justifyContent: "center",
    alignSelf: "center",
    marginTop: 6,
  },
  whatText: {
    color: colors.accentText,
    fontSize: 15,
    fontWeight: "600",
    textDecorationLine: "underline",
  },
  demo: {
    marginTop: "auto",
    paddingTop: 40,
    gap: 2,
    alignItems: "flex-start",
  },
  demoTitle: { color: colors.ink3, fontSize: 13, fontWeight: "600" },
  demoLink: { minHeight: 44, justifyContent: "center" },
  demoLinkText: {
    color: colors.ink2,
    fontSize: 15,
    textDecorationLine: "underline",
  },
});
