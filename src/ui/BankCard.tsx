// «Tu cuenta bancaria»: estado de la CLABE, la frase del banco tal cual, reintento
// cuando se puede y corregirla. La usan la bienvenida y Ajustes. El estado se
// actualiza solo con `bank.updated` (el worker registra la CLABE con pey).
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, View } from "react-native";
import { api } from "../api/client";
import { ApiError, call, callWithStatus, errorMessage } from "../api/errors";
import { useApi } from "../hooks/useApi";
import { bankView, retryErrorMessage } from "../lib/bank";
import { useAppEvents } from "../state/events";
import { colors, themed } from "../theme/tokens";
import { Button, Card, Chip, ErrorBox, Loading, ui } from "./kit";
import { Text } from "./Text";

export function BankCard() {
  const me = useApi(() => call(api.GET("/me")), []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = me.reload;
  useFocusEffect(
    useCallback(() => {
      void reload({ silent: true });
    }, [reload]),
  );
  // El estado lo cambia el worker: al llegar `bank.updated` se vuelve a leer /me.
  useAppEvents(["bank.updated"], () => void reload({ silent: true }));

  async function retry() {
    setBusy(true);
    setError(null);
    try {
      const r = await callWithStatus(api.POST("/me/bank/retry"));
      me.setData(() => r.data);
    } catch (e) {
      setError(
        e instanceof ApiError
          ? retryErrorMessage(e.status, errorMessage(e))
          : errorMessage(e),
      );
      void reload({ silent: true });
    } finally {
      setBusy(false);
    }
  }

  if (me.loading) return <Loading />;
  if (!me.data)
    return (
      <ErrorBox
        message={me.error ?? "No se pudo cargar."}
        onRetry={() => me.reload()}
      />
    );
  const { profile, bank } = me.data;
  if (!profile || !bank)
    return (
      <Card>
        <Text style={ui.ink3}>
          Cuenta de la plataforma: no tiene cuenta bancaria propia.
        </Text>
      </Card>
    );
  const v = bankView(bank);

  return (
    <Card style={ui.gapS}>
      <View style={s.row}>
        <Text style={ui.strong}>CLABE {profile.clabeMasked}</Text>
        <Chip label={v.label} tone={v.tone} />
      </View>
      <Text style={ui.ink2}>{profile.holder}</Text>
      <Text style={s.message} accessibilityLiveRegion="polite">
        {v.message}
      </Text>
      {v.working ? (
        <Text style={ui.ink3}>Se actualiza sola cuando el banco responde.</Text>
      ) : null}
      {v.status !== "activa" ? (
        <Text style={ui.ink3}>
          Mientras no esté activa, tus cobros llegan a la cuenta de la
          plataforma.
        </Text>
      ) : null}
      {error ? <ErrorBox message={error} /> : null}
      <View style={s.actions}>
        {v.canRetry ? (
          <Button
            label="Volver a intentar"
            hint="Pide otro registro con los mismos datos"
            compact
            onPress={retry}
            busy={busy}
          />
        ) : null}
        <Button
          label={v.suggestFix ? "Corregir CLABE o titular" : "Cambiar CLABE"}
          kind={v.canRetry ? "secondary" : v.suggestFix ? "primary" : "ghost"}
          compact
          hint="Abre tu perfil para editar la cuenta"
          onPress={() => router.push("/perfil")}
          disabled={busy}
        />
      </View>
    </Card>
  );
}

const s = themed(() =>
  StyleSheet.create({
    row: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
    },
    message: { color: colors.ink, fontSize: 15, lineHeight: 21 },
    actions: { gap: 8, marginTop: 4 },
  }),
);
