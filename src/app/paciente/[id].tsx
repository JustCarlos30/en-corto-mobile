import { router, useLocalSearchParams } from "expo-router";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { api } from "../../api/client";
import { call } from "../../api/errors";
import { useApi } from "../../hooks/useApi";
import { formatPhone } from "../../lib/format";
import { useVocab } from "../../state/business";
import { colors, themed } from "../../theme/tokens";
import {
  Button,
  Card,
  Empty,
  ErrorBox,
  KV,
  Loading,
  Section,
  ui,
} from "../../ui/kit";
import { ChargeRow } from "../../ui/rows";
import { Text } from "../../ui/Text";

export default function PacienteDetalle() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const v = useVocab();
  const patient = useApi(
    () => call(api.GET("/patients/{id}", { params: { path: { id } } })),
    [id],
  );

  if (patient.loading)
    return (
      <View style={ui.page}>
        <Loading />
      </View>
    );
  if (!patient.data) {
    return (
      <View style={[ui.page, ui.pad, { paddingTop: 20 }]}>
        <ErrorBox
          message={patient.error ?? `No encontramos a este ${v.client}.`}
          onRetry={() => patient.reload()}
        />
      </View>
    );
  }
  const p = patient.data;

  return (
    <ScrollView
      style={ui.page}
      contentContainerStyle={[ui.pad, { paddingTop: 16 }]}
      refreshControl={
        <RefreshControl
          refreshing={patient.refreshing}
          onRefresh={() => patient.reload()}
          tintColor={colors.accentText}
        />
      }
    >
      <Text style={s.name} accessibilityRole="header">
        {p.alias}
      </Text>
      <Card>
        <KV k="Teléfono" v={formatPhone(p.phone)} />
        <KV
          k="Consentimiento"
          v={p.consent ? "Sí, para mensajes y cobros" : "No"}
        />
        <KV k="Recordatorios" v={p.reminders ? "Activos" : "Apagados"} />
        <KV k="Pagos confirmados" v={String(p.stats.verifiedPayments ?? 0)} />
        <KV k="Faltas" v={String(p.stats.missed ?? 0)} />
      </Card>
      <View style={{ marginTop: 16, gap: 10 }}>
        <Button
          label="Nueva cita y cobro"
          kind="secondary"
          hint="Prepara el cobro para que lo apruebes, sin escribirle a En Corto"
          disabled={!p.consent}
          onPress={() =>
            router.push({
              pathname: "/accion",
              params: { kind: "cobrar", alias: p.alias },
            })
          }
        />
        <Button
          label={`Mensaje al ${v.client}`}
          kind="secondary"
          hint="Arma un mensaje que tú apruebas; solo si te escribió en las últimas 24 horas"
          disabled={!p.consent}
          onPress={() =>
            router.push({
              pathname: "/accion",
              params: { kind: "mensaje", patientId: p.id, alias: p.alias },
            })
          }
        />
        {!p.consent ? (
          <Text style={[ui.ink3, { marginTop: 6 }]}>
            Sin consentimiento no se le puede cobrar ni escribir.
          </Text>
        ) : null}
      </View>
      <Section title="Historial de cobros">
        {p.charges.length ? (
          p.charges.map((c) => (
            <View key={c.id} style={{ marginBottom: 8 }}>
              <ChargeRow charge={c} showDay />
            </View>
          ))
        ) : (
          <Empty title="Sin cobros todavía." />
        )}
      </Section>
    </ScrollView>
  );
}

const s = themed(() =>
  StyleSheet.create({
    name: {
      color: colors.ink,
      fontSize: 28,
      fontWeight: "700",
      marginBottom: 14,
    },
  }),
);
