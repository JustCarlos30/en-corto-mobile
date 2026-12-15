// Alta (sesión con alcance `signup`): borrador → resumen → confirmar.
// Confirmar es el «Sí» del alta: activa la cuenta y registra la CLABE en pey.
import { useEffect, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api } from "../api/client";
import { ApiError, call, errorMessage } from "../api/errors";
import type { SignupDraft } from "../api/types";
import { formatMoney, pesosInput } from "../lib/format";
import {
  emptyProfileForm,
  type ProfileErrors,
  type ProfileForm,
  validateProfileForm,
} from "../lib/profile";
import { useAuth } from "../state/auth";
import { onboarding } from "../state/onboarding";
import { colors } from "../theme/tokens";
import { Button, Card, ErrorBox, KV, Loading, Title, ui } from "../ui/kit";
import { ProfileFields } from "../ui/ProfileFields";
import { DemoBanner } from "../ui/rows";

export default function Alta() {
  const { refreshScope, logout } = useAuth();
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState<ProfileForm>(emptyProfileForm);
  const [errors, setErrors] = useState<ProfileErrors>({});
  const [draft, setDraft] = useState<SignupDraft | null>(null);
  const [savedDraft, setSavedDraft] = useState<SignupDraft | null>(null);
  const [step, setStep] = useState<"form" | "summary">("form");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    call(api.GET("/signup/draft"))
      .then(async (r) => {
        if (r.status === "activa") {
          await refreshScope();
          return;
        }
        if (r.draft) {
          setSavedDraft(r.draft);
          setForm({
            name: r.draft.name,
            clinic: r.draft.clinic,
            specialty: r.draft.specialty ?? "",
            price: pesosInput(r.draft.priceMinor),
            deposit: r.draft.depositMinor
              ? pesosInput(r.draft.depositMinor)
              : "",
            clabe: "",
            holder: r.draft.holder,
          });
        }
      })
      .catch((e) => setError(errorMessage(e)))
      .finally(() => setLoading(false));
  }, [refreshScope]);

  async function save() {
    const v = validateProfileForm(form, { clabeRequired: true });
    if (!v.ok) {
      setErrors(v.errors);
      return;
    }
    setErrors({});
    setBusy(true);
    setError(null);
    try {
      const { clabe, ...rest } = v.values;
      const r = await call(
        api.PUT("/signup/draft", { body: { ...rest, clabe: clabe as string } }),
      );
      setDraft(r.draft);
      setStep("summary");
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        await refreshScope();
        return;
      }
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      await call(api.POST("/signup/confirm"));
      onboarding.offer();
      // Las sesiones `signup` ya son `operator`: rotar el par lo refleja.
      await refreshScope();
    } catch (e) {
      onboarding.finish();
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={ui.page}>
      <DemoBanner />
      <KeyboardAvoidingView
        style={ui.grow}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={[ui.pad, s.wrap]}
          keyboardShouldPersistTaps="handled"
        >
          {loading ? (
            <Loading />
          ) : step === "form" ? (
            <>
              <Title sub="Con esto mandamos tus cobros por CoDi a la cuenta que elijas.">
                Tu consultorio
              </Title>
              <ProfileFields
                form={form}
                errors={errors}
                onChange={(p) => setForm((f) => ({ ...f, ...p }))}
                clabeHelp={
                  savedDraft
                    ? `Por seguridad vuelve a escribirla (guardada: ${savedDraft.clabeMasked}).`
                    : "Revisamos el dígito de control antes de guardar."
                }
              />
              {error ? <ErrorBox message={error} /> : null}
              <Button
                label="Revisar"
                onPress={save}
                busy={busy}
                style={s.cta}
              />
              <Button label="Usar otro número" kind="ghost" onPress={logout} />
            </>
          ) : draft ? (
            <>
              <Title sub="Revisa que todo esté bien. Al confirmar se activa tu cuenta y registramos tu CLABE con el banco. Después puedes conectar tu calendario.">
                ¿Todo bien?
              </Title>
              <Card>
                <KV k="Nombre" v={draft.name} />
                <KV k="Consultorio" v={draft.clinic} />
                {draft.specialty ? (
                  <KV k="Especialidad" v={draft.specialty} />
                ) : null}
                <KV k="Precio" v={formatMoney(draft.priceMinor)} />
                <KV
                  k="Anticipo"
                  v={
                    draft.depositMinor
                      ? formatMoney(draft.depositMinor)
                      : "Sin anticipo"
                  }
                />
                <KV k="CLABE" v={draft.clabeMasked} />
                <KV k="Titular" v={draft.holder} />
              </Card>
              {error ? <ErrorBox message={error} /> : null}
              <View style={s.actions}>
                <Button label="Confirmar alta" onPress={confirm} busy={busy} />
                <Button
                  label="Corregir"
                  kind="secondary"
                  onPress={() => setStep("form")}
                  disabled={busy}
                />
              </View>
            </>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  wrap: { paddingTop: 12 },
  cta: { marginTop: 8, marginBottom: 8 },
  actions: { gap: 10, marginTop: 16 },
  muted: { color: colors.ink2 },
});
