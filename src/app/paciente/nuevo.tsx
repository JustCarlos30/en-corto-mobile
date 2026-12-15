// Alta de un paciente. Guardar no le escribe a nadie: solo lo registra, con
// el consentimiento que declara la operadora.
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ScrollView, StyleSheet, Switch, View } from "react-native";
import { api } from "../../api/client";
import { call, errorMessage } from "../../api/errors";
import { formatDateTime, normalizePhone } from "../../lib/format";
import { firstChargeDraft, WELCOME_COPY } from "../../lib/welcome-copy";
import { useVocab } from "../../state/business";
import { colors, themed } from "../../theme/tokens";
import { KeyboardScreen } from "../../ui/KeyboardScreen";
import { Button, Card, ErrorBox, Field, ui } from "../../ui/kit";
import { ProcessRow } from "../../ui/Process";
import { Text } from "../../ui/Text";

export default function NuevoPaciente() {
  const v = useVocab();
  // Desde «Cobra tu primera consulta»: al guardar se abre el chat con el cobro
  // ya escrito (ella lo manda; no se envía solo).
  const { cobrar } = useLocalSearchParams<{ cobrar?: string }>();
  const firstCharge = cobrar === "1";
  const [alias, setAlias] = useState("");
  const [phone, setPhone] = useState("");
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<{ alias?: string; phone?: string }>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Lo que quedó registrado, para enseñarlo paso por paso.
  const [done, setDone] = useState<{
    name: string;
    consent: boolean;
    at: string;
  } | null>(null);

  async function save() {
    const name = alias.trim();
    const tel = normalizePhone(phone);
    const e: typeof errors = {};
    if (!name || name.length > 80)
      e.alias = "Escribe su nombre (hasta 80 letras).";
    if (!tel) e.phone = "Escribe su teléfono a 10 dígitos.";
    setErrors(e);
    if (e.alias || e.phone) return;
    setBusy(true);
    setError(null);
    try {
      const r = await call(
        api.POST("/patients", {
          body: { patients: [{ alias: name, phone: tel as string, consent }] },
        }),
      );
      if (r.saved === 0) {
        setError("Ese teléfono ya estaba registrado.");
      } else if (firstCharge) {
        // Regresa al chat si ya estaba abajo; si no (vino de «Listo»), lo abre.
        router.dismissTo({
          pathname: "/chat",
          params: { draft: firstChargeDraft(name), t: String(Date.now()) },
        });
      } else {
        setDone({ name, consent, at: new Date().toISOString() });
        setAlias("");
        setPhone("");
        setConsent(false);
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardScreen style={ui.page}>
      <Stack.Screen options={{ title: `Nuevo ${v.client}` }} />
      <ScrollView
        contentContainerStyle={[ui.pad, { paddingTop: 16 }]}
        keyboardShouldPersistTaps="handled"
      >
        {done ? (
          <Card style={s.log}>
            <View accessible accessibilityLiveRegion="polite">
              <ProcessRow
                agent="quien"
                text={`Registró a ${done.name}`}
                note={formatDateTime(done.at)}
                tone="ok"
              />
              <ProcessRow
                text={
                  done.consent
                    ? "Aceptó recibir mensajes y cobros"
                    : "Sin permiso: no se le escribe ni se le cobra"
                }
                note={done.consent ? "Así lo declaraste tú" : null}
                tone={done.consent ? "ok" : "off"}
              />
              <ProcessRow text="No le escribimos nada" tone="ok" last />
            </View>
            {done.consent ? (
              <Button
                label={`Cobrarle a ${done.name.split(" ")[0]}`}
                kind="secondary"
                hint="Abre el chat con el cobro ya escrito; tú lo mandas"
                onPress={() =>
                  router.dismissTo({
                    pathname: "/chat",
                    params: {
                      draft: firstChargeDraft(done.name),
                      t: String(Date.now()),
                    },
                  })
                }
              />
            ) : null}
          </Card>
        ) : (
          <Text style={s.lead}>
            Quién es quién lo registra para que tu equipo sepa a quién cobrarle.
            Guardar no le escribe a nadie.
          </Text>
        )}
        <Field
          label="Nombre"
          value={alias}
          onChangeText={setAlias}
          error={errors.alias}
          placeholder="Ej. Ana López"
          maxLength={80}
        />
        <Field
          label="Teléfono (WhatsApp)"
          value={phone}
          onChangeText={setPhone}
          error={errors.phone}
          keyboardType="phone-pad"
          placeholder="55 1234 5678"
          maxLength={18}
        />
        <View style={s.consent}>
          <View style={ui.grow}>
            <Text style={ui.ink}>
              Aceptó recibir mensajes y cobros por WhatsApp
            </Text>
            <Text style={ui.ink3}>
              Queda registrado que tú lo declaraste y cuándo.
            </Text>
          </View>
          <Switch
            value={consent}
            onValueChange={setConsent}
            accessibilityLabel={`El ${v.client} aceptó recibir mensajes y cobros`}
            trackColor={{ true: colors.accent, false: colors.line }}
            thumbColor={colors.ink}
          />
        </View>
        {error ? <ErrorBox message={error} /> : null}
        <View style={s.actions}>
          <Button label={`Guardar ${v.client}`} onPress={save} busy={busy} />
          <Button
            label={firstCharge ? WELCOME_COPY.toChat : "Listo"}
            kind="ghost"
            onPress={() =>
              router.canGoBack() ? router.back() : router.replace("/chat")
            }
            disabled={busy}
          />
        </View>
      </ScrollView>
    </KeyboardScreen>
  );
}

const s = themed(() =>
  StyleSheet.create({
    consent: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingVertical: 10,
      marginBottom: 12,
    },
    actions: { gap: 10, marginTop: 8 },
    log: { gap: 12, marginBottom: 20 },
    lead: {
      color: colors.ink2,
      fontSize: 14,
      lineHeight: 20,
      marginBottom: 16,
    },
  }),
);
