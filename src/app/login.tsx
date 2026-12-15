import { useEffect, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { API_MOCK } from "../api/config";
import { ApiError, errorMessage } from "../api/errors";
import { formatPhone, normalizePhone } from "../lib/format";
import { useAuth } from "../state/auth";
import { colors } from "../theme/tokens";
import { AgentAvatar } from "../ui/AgentAvatar";
import { Button, ErrorBox, Field, ui } from "../ui/kit";
import { DemoBanner } from "../ui/rows";
import { Text } from "../ui/Text";

type Step =
  | { kind: "phone" }
  | { kind: "code"; phone: string; resendAt: number; testCode?: string };

export default function Login() {
  const { requestCode, verifyCode, endedBy } = useAuth();
  const [step, setStep] = useState<Step>({ kind: "phone" });
  const [phoneInput, setPhoneInput] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (step.kind !== "code") return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [step.kind]);

  const phone = normalizePhone(phoneInput);

  async function send(to: string) {
    setBusy(true);
    setError(null);
    try {
      const r = await requestCode(to);
      setStep({
        kind: "code",
        phone: to,
        resendAt: Date.now() + r.resendAfterSeconds * 1000,
        testCode: r.testCode,
      });
      setCode("");
    } catch (e) {
      setError(
        e instanceof ApiError && e.retryAfter
          ? `Espera ${e.retryAfter} s para pedir otro código.`
          : errorMessage(e),
      );
    } finally {
      setBusy(false);
    }
  }

  async function verify() {
    if (step.kind !== "code") return;
    setBusy(true);
    setError(null);
    try {
      await verifyCode(step.phone, code);
      // El layout cambia de pantalla según el alcance (signup u operator).
    } catch (e) {
      setError(
        e instanceof ApiError && e.status === 401
          ? "El código no es correcto o ya venció. Revisa tu WhatsApp o pide otro."
          : errorMessage(e),
      );
      setBusy(false);
    }
  }

  const wait =
    step.kind === "code"
      ? Math.max(0, Math.ceil((step.resendAt - now) / 1000))
      : 0;

  return (
    <SafeAreaView style={ui.page}>
      <DemoBanner />
      <KeyboardAvoidingView
        style={ui.grow}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={s.wrap}
          keyboardShouldPersistTaps="handled"
        >
          <AgentAvatar id="en-corto" size={84} />
          <View style={s.brandRow}>
            <Text style={s.brand} accessibilityRole="header">
              En Corto
            </Text>
            <View style={s.dot} />
          </View>
          <Text style={s.lead}>
            Cobra tus consultas por WhatsApp con CoDi. Te avisamos «¡Ya cayó!»
            cuando el banco confirma.
          </Text>

          {endedBy === "expired" && step.kind === "phone" ? (
            <Text style={s.note} accessibilityLiveRegion="polite">
              Tu sesión terminó. Entra de nuevo con tu número.
            </Text>
          ) : null}

          {step.kind === "phone" ? (
            <View>
              <Field
                label="Tu número de WhatsApp"
                help="Tu número es tu cuenta. Te mandamos un código por WhatsApp."
                value={phoneInput}
                onChangeText={setPhoneInput}
                keyboardType="phone-pad"
                autoComplete="tel"
                textContentType="telephoneNumber"
                placeholder="55 1234 5678"
                maxLength={18}
                onSubmitEditing={() => phone && send(phone)}
              />
              {error ? <ErrorBox message={error} /> : null}
              <Button
                label="Mandarme el código"
                onPress={() => phone && send(phone)}
                disabled={!phone}
                busy={busy}
                style={s.cta}
              />
              {API_MOCK ? (
                <Text style={s.hint}>
                  Demo: cualquier número entra con el código 123456. Si termina
                  en 0000 (p. ej. 55 0000 0000) verás el alta.
                </Text>
              ) : null}
            </View>
          ) : (
            <View>
              <Text style={s.sentTo}>
                Te mandamos un código por WhatsApp al {formatPhone(step.phone)}.
              </Text>
              {step.testCode ? (
                <Text style={s.hint} accessibilityLiveRegion="polite">
                  Código de prueba: {step.testCode}
                </Text>
              ) : null}
              <Field
                label="Código de 6 dígitos"
                value={code}
                onChangeText={(t) => setCode(t.replace(/\D/g, "").slice(0, 6))}
                keyboardType="number-pad"
                autoComplete="one-time-code"
                textContentType="oneTimeCode"
                placeholder="000000"
                maxLength={6}
                autoFocus
                style={s.code}
                onSubmitEditing={() => code.length === 6 && verify()}
              />
              {error ? <ErrorBox message={error} /> : null}
              <Button
                label="Entrar"
                onPress={verify}
                disabled={code.length !== 6}
                busy={busy}
                style={s.cta}
              />
              <View style={s.row}>
                <Button
                  kind="ghost"
                  compact
                  label="Cambiar número"
                  onPress={() => {
                    setStep({ kind: "phone" });
                    setError(null);
                  }}
                />
                <Button
                  kind="ghost"
                  compact
                  label={
                    wait > 0 ? `Otro código en ${wait} s` : "Mandar otro código"
                  }
                  disabled={wait > 0 || busy}
                  onPress={() => send(step.phone)}
                />
              </View>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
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
  sentTo: { color: colors.ink, fontSize: 16, lineHeight: 23, marginBottom: 12 },
  code: { fontSize: 26, letterSpacing: 8, fontVariant: ["tabular-nums"] },
  cta: { marginTop: 8 },
  hint: {
    color: colors.ink3,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 14,
    marginBottom: 6,
  },
  row: { flexDirection: "row", justifyContent: "space-between", marginTop: 8 },
});
