// Editar perfil (PATCH /me con solo lo que cambió). Cambiar CLABE o titular
// vuelve a registrar la cuenta con el banco; el teléfono no se cambia: es la cuenta.
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { api } from "../api/client";
import { call, errorMessage } from "../api/errors";
import { useApi } from "../hooks/useApi";
import {
  emptyProfileForm,
  type ProfileErrors,
  type ProfileForm,
  profileForm,
  profilePatch,
  validateProfileForm,
} from "../lib/profile";
import { colors, themed } from "../theme/tokens";
import { KeyboardScreen } from "../ui/KeyboardScreen";
import { Button, ErrorBox, Loading, ui } from "../ui/kit";
import { ProfileFields } from "../ui/ProfileFields";
import { Text } from "../ui/Text";

export default function Perfil() {
  const me = useApi(() => call(api.GET("/me")), []);
  const [form, setForm] = useState<ProfileForm>(emptyProfileForm);
  const [errors, setErrors] = useState<ProfileErrors>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (me.data?.profile) setForm(profileForm(me.data.profile));
  }, [me.data]);

  async function save() {
    const p = me.data?.profile;
    if (!p) return;
    const v = validateProfileForm(form, { clabeRequired: false });
    if (!v.ok) {
      setErrors(v.errors);
      return;
    }
    setErrors({});
    const body = profilePatch(v.values, p);
    if (Object.keys(body).length === 0) {
      router.back();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await call(api.PATCH("/me", { body }));
      router.back();
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  if (me.loading)
    return (
      <View style={ui.page}>
        <Loading />
      </View>
    );
  if (!me.data) {
    return (
      <View style={[ui.page, ui.pad, { paddingTop: 20 }]}>
        <ErrorBox
          message={me.error ?? "No se pudo cargar."}
          onRetry={() => me.reload()}
        />
      </View>
    );
  }
  const profile = me.data.profile;
  if (!profile) {
    // Operadora fija de la plataforma (ADR 0017): sin perfil editable.
    return (
      <View style={[ui.page, ui.pad, { paddingTop: 20 }]}>
        <Text style={ui.ink2}>
          Esta cuenta es de la plataforma: no tiene perfil ni cuenta bancaria
          que editar.
        </Text>
      </View>
    );
  }
  const bankChange =
    form.clabe.trim() !== "" || form.holder.trim() !== profile.holder;

  return (
    <KeyboardScreen style={ui.page}>
      <ScrollView
        contentContainerStyle={[ui.pad, { paddingTop: 16 }]}
        keyboardShouldPersistTaps="handled"
      >
        <ProfileFields
          form={form}
          errors={errors}
          onChange={(patch) => setForm((f) => ({ ...f, ...patch }))}
          clabeHelp={`Actual: ${profile.clabeMasked}. Déjala vacía para no cambiarla.`}
        />
        {bankChange ? (
          <Text style={s.warn}>
            Al cambiar la CLABE o el titular volvemos a registrar tu cuenta con
            el banco y te avisamos aquí, en la app.
          </Text>
        ) : null}
        {error ? <ErrorBox message={error} /> : null}
        <View style={s.actions}>
          <Button label="Guardar" onPress={save} busy={busy} />
          <Button
            label="Cancelar"
            kind="ghost"
            onPress={() => router.back()}
            disabled={busy}
          />
        </View>
      </ScrollView>
    </KeyboardScreen>
  );
}

const s = themed(() =>
  StyleSheet.create({
    warn: { color: colors.ink, fontSize: 14, lineHeight: 20, marginBottom: 12 },
    actions: { gap: 10, marginTop: 8 },
  }),
);
