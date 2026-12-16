// Estado de la CLABE en una línea: «CLABE •••• 7198 · Activándose» y debajo
// cuándo se activa (lib/bank.ts, bankLine: la única versión de esta frase).
// Rechazada: la frase del banco, reintento cuando se puede y corregirla. Si
// se cobra sin CLABE activa, debajo va la línea del modo prueba. La
// usan Listo (sin tarjeta), Conectores y Ajustes. Se actualiza sola con
// `bank.updated` (el worker registra la CLABE con pey).
import { router, useFocusEffect } from "expo-router";
import { type ReactNode, useCallback, useState } from "react";
import { StyleSheet, View } from "react-native";
import { api } from "../api/client";
import { ApiError, call, callWithStatus, errorMessage } from "../api/errors";
import { useApi } from "../hooks/useApi";
import {
  BANK_COPY,
  bankLine,
  chargeBlockedText,
  chargeNotice,
  retryErrorMessage,
} from "../lib/bank";
import { useVocab } from "../state/business";
import { useAppEvents } from "../state/events";
import { colors, themed } from "../theme/tokens";
import { Button, Card, Chip, ErrorBox, Loading, ui } from "./kit";
import { Text } from "./Text";

function Shell({ bare, children }: { bare?: boolean; children: ReactNode }) {
  return bare ? (
    <View style={ui.gapS}>{children}</View>
  ) : (
    <Card style={ui.gapS}>{children}</Card>
  );
}

export function BankCard({
  bare,
  manage = true,
}: {
  /** Sin tarjeta alrededor (Listo). */
  bare?: boolean;
  /** Ofrece cambiar la CLABE (Conectores y Ajustes). */
  manage?: boolean;
}) {
  const me = useApi(() => call(api.GET("/me")), []);
  const v = useVocab();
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
  const blocked = me.data.canCharge === false;
  if (!profile || !bank)
    return (
      <Shell bare={bare}>
        <Text style={ui.ink3}>
          Cuenta de la plataforma: no tiene cuenta bancaria propia.
        </Text>
        {blocked ? (
          <Text style={ui.ink3}>{chargeBlockedText(v.clients)}</Text>
        ) : null}
      </Shell>
    );
  const l = bankLine(bank, profile.clabeMasked);
  // Se cobra aunque la CLABE no esté activa: a la cuenta de prueba.
  const kind = chargeNotice(bank.status, me.data.canCharge !== false);
  const testMode = kind === "test" || kind === "test-rejected";

  return (
    <Shell bare={bare}>
      <View
        style={s.row}
        accessible
        accessibilityLabel={l.text}
        accessibilityLiveRegion="polite"
      >
        <Text style={s.clabe}>{l.clabe}</Text>
        <Text style={s.dot} accessibilityElementsHidden>
          ·
        </Text>
        <Chip label={l.label} tone={l.tone} />
      </View>
      {l.note ? <Text style={s.note}>{l.note}</Text> : null}
      {blocked ? (
        <Text style={s.note}>{chargeBlockedText(v.clients)}</Text>
      ) : null}
      {l.error ? <Text style={s.note}>{l.error}</Text> : null}
      {testMode ? <Text style={s.note}>{BANK_COPY.testModeLine}</Text> : null}
      {error ? <ErrorBox message={error} /> : null}
      {l.canRetry || l.suggestFix || manage ? (
        <View style={s.actions}>
          {l.canRetry ? (
            <Button
              label="Volver a intentar"
              hint="Pide otro registro con los mismos datos"
              compact
              onPress={retry}
              busy={busy}
            />
          ) : null}
          {l.suggestFix || manage ? (
            <Button
              label={
                l.suggestFix ? "Corregir CLABE o titular" : "Cambiar CLABE"
              }
              kind={
                l.canRetry ? "secondary" : l.suggestFix ? "primary" : "ghost"
              }
              compact
              hint="Abre tu perfil para editar la cuenta"
              onPress={() => router.push("/perfil")}
              disabled={busy}
              style={l.suggestFix ? undefined : s.ghost}
            />
          ) : null}
        </View>
      ) : null}
    </Shell>
  );
}

const s = themed(() =>
  StyleSheet.create({
    row: {
      flexDirection: "row",
      alignItems: "center",
      flexWrap: "wrap",
      gap: 8,
    },
    clabe: {
      color: colors.ink,
      fontSize: 17,
      fontWeight: "600",
      fontVariant: ["tabular-nums"],
    },
    dot: { color: colors.ink3, fontSize: 17 },
    note: { color: colors.ink2, fontSize: 15, lineHeight: 21 },
    actions: { gap: 8, marginTop: 4, alignItems: "flex-start" },
    ghost: { marginLeft: -14 },
  }),
);
