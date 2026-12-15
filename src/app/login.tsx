import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { API_MOCK } from "../api/config";
import {
  type GoogleLoginError,
  type GoogleLoginOutcome,
  parseLoginParams,
} from "../lib/google-login";
import { useAuth } from "../state/auth";
import { colors } from "../theme/tokens";
import { AgentAvatar } from "../ui/AgentAvatar";
import { ErrorBox, ui } from "../ui/kit";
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
  const { signInWithGoogle, handleLoginReturn, endedBy } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{ code?: string; error?: string }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  const start = (demo?: "operator" | "signup" | GoogleLoginError) => {
    setError(null);
    run(signInWithGoogle(demo));
  };

  return (
    <SafeAreaView style={ui.page}>
      <DemoBanner />
      <ScrollView contentContainerStyle={s.wrap}>
        <AgentAvatar id="en-corto" size={84} />
        <View style={s.brandRow}>
          <Text style={s.brand} accessibilityRole="header">
            En Corto
          </Text>
          <View style={s.dot} />
        </View>
        <Text style={s.lead}>
          Cobra tus consultas con CoDi. Te avisamos «¡Ya cayó!» cuando el banco
          confirma.
        </Text>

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
          accessibilityLabel="Entrar con Google"
          accessibilityState={{ disabled: busy, busy }}
          style={({ pressed }) => [
            s.cta,
            busy && s.ctaOff,
            pressed && !busy && s.ctaPressed,
          ]}
        >
          <GoogleMark />
          <Text style={s.ctaText}>
            {busy ? "Entrando…" : "Entrar con Google"}
          </Text>
        </Pressable>
        <Text style={s.hint}>
          Tu cuenta de Google es tu cuenta de En Corto. No hay contraseña que
          recordar.
        </Text>
        {API_MOCK ? (
          <View style={s.demo}>
            <Text style={s.hint}>Demo: entra como la cuenta de ejemplo.</Text>
            <Pressable
              onPress={() => start("signup")}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel="Demo: cuenta nueva"
            >
              <Text style={s.demoLink}>Ver el alta (cuenta nueva)</Text>
            </Pressable>
            <Pressable
              onPress={() => start("no-vinculada")}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel="Demo: cuenta sin acceso"
            >
              <Text style={s.demoLink}>Ver un error (sin acceso)</Text>
            </Pressable>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  wrap: { padding: 24, paddingTop: 56, gap: 8, flexGrow: 1 },
  brandRow: { flexDirection: "row", alignItems: "flex-end", marginBottom: 8 },
  brand: {
    color: colors.ink,
    fontSize: 40,
    fontWeight: "700",
    letterSpacing: -1,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.accent,
    marginLeft: 6,
    marginBottom: 12,
  },
  lead: { color: colors.ink2, fontSize: 17, lineHeight: 25, marginBottom: 28 },
  note: { color: colors.ink, fontSize: 15, marginBottom: 16 },
  cta: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    minHeight: 52,
    borderRadius: 14,
    backgroundColor: colors.accent,
    marginTop: 8,
  },
  ctaOff: { opacity: 0.6 },
  ctaPressed: { opacity: 0.85 },
  ctaText: { color: colors.accentInk, fontSize: 17, fontWeight: "700" },
  mark: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
  },
  markG: { color: "#4285f4", fontSize: 16, fontWeight: "800", lineHeight: 20 },
  hint: { color: colors.ink3, fontSize: 13, lineHeight: 19, marginTop: 14 },
  demo: { marginTop: 24, gap: 10 },
  demoLink: {
    color: colors.ink2,
    fontSize: 14,
    textDecorationLine: "underline",
  },
});
