// «Conecta tus herramientas»: primera fase de la bienvenida, justo después de
// activar la cuenta y una sola vez (state/onboarding.ts). Opcional: solo la
// agenda. Google Calendar con el flujo de conexión de siempre (incluidas las
// opciones de demo); Outlook Calendar se ve pero todavía no se toca. El botón
// de abajo lleva a «Listo»: «Continuar» si conectó, «Lo hago después» si no.
//
// La vuelta de Google cae aquí: la conexión se canjea en useCalendarConnect
// sin salir de la pantalla, y si el sistema abre `encorto://conexion`, esa ruta
// regresa a /bienvenida, que sigue en esta fase (guardada en el teléfono).
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api } from "../api/client";
import { call } from "../api/errors";
import { useApi } from "../hooks/useApi";
import { useCalendarConnect } from "../hooks/useCalendarConnect";
import { TOOLS_COPY, toolsFooter } from "../lib/welcome-copy";
import { onboarding } from "../state/onboarding";
import { colors, radius, themed } from "../theme/tokens";
import { AgentAvatar } from "./AgentAvatar";
import { Icon } from "./Icon";
import { Button, Chip, ui } from "./kit";
import { DemoBanner } from "./rows";
import { Text } from "./Text";

const PROVIDER = "google-calendar";

/** Mascota y wordmark, como en la entrada; sin «Salir»: la cuenta ya está activa. */
function BrandBar() {
  return (
    <View style={s.bar}>
      <AgentAvatar id="en-corto" size={32} />
      <View style={s.wordmark} accessible accessibilityLabel="En Corto">
        <Text style={s.brand}>En Corto</Text>
        <View style={s.brandDot} />
      </View>
    </View>
  );
}

function GoogleRow({
  connected,
  loading,
  onConnected,
}: {
  connected: boolean;
  loading: boolean;
  onConnected: () => void;
}) {
  // Cualquier conexión que termine (aquí o en una copia de esta pantalla que
  // se volvió a montar con la vuelta de Google) avisa y se relee el estado.
  const connect = useCalendarConnect(onConnected);
  const failed =
    connect.outcome &&
    connect.outcome.kind !== "connected" &&
    connect.outcome.kind !== "already"
      ? connect.outcome.message
      : null;

  return (
    <View style={s.rowWrap}>
      <View style={s.row}>
        <View style={s.icon}>
          <Icon name="agenda" size={20} color={colors.ink} />
        </View>
        <View style={s.body}>
          <Text style={s.name}>{TOOLS_COPY.google}</Text>
          <Text style={s.help}>{TOOLS_COPY.googleHelp}</Text>
        </View>
        <View style={s.action} accessibilityLiveRegion="polite">
          {connected ? (
            <View
              accessible
              accessibilityLabel={`${TOOLS_COPY.google}, ${TOOLS_COPY.connected}`}
            >
              <Chip label={TOOLS_COPY.connected} tone="ok" />
            </View>
          ) : loading ? (
            <ActivityIndicator color={colors.ink2} />
          ) : (
            <Button
              label={TOOLS_COPY.connect}
              compact
              hint="Abre una ventana segura para autorizar con Google"
              onPress={() => void connect.start(PROVIDER)}
              busy={connect.busy && !connect.demoPending}
              disabled={connect.demoPending}
            />
          )}
        </View>
      </View>

      {connect.demoPending ? (
        <View style={s.demo}>
          <Text style={s.demoTitle}>Modo demo: así regresaría Google</Text>
          <View style={s.demoRow}>
            <Button
              label="Autorizar"
              compact
              style={s.demoBtn}
              onPress={() => connect.demoChoose("autorizado")}
            />
            <Button
              label="Cancelar"
              kind="secondary"
              compact
              style={s.demoBtn}
              onPress={() => connect.demoChoose("cancelado")}
            />
          </View>
        </View>
      ) : null}
      {failed ? (
        <Text style={s.error} accessibilityRole="alert">
          {failed}
        </Text>
      ) : null}
    </View>
  );
}

function OutlookRow() {
  return (
    <View
      style={[s.row, s.sep]}
      accessible
      accessibilityLabel={TOOLS_COPY.outlookA11y}
      accessibilityState={{ disabled: true }}
    >
      <View style={[s.icon, s.off]}>
        <Icon name="agenda" size={20} color={colors.ink3} />
      </View>
      <View style={s.body}>
        <Text style={[s.name, s.nameOff]}>{TOOLS_COPY.outlook}</Text>
      </View>
      <View style={s.action}>
        <Chip label={TOOLS_COPY.soon} />
      </View>
    </View>
  );
}

export function ToolsStep() {
  const conns = useApi(() => call(api.GET("/connections")), []);
  const [leaving, setLeaving] = useState(false);
  // Al volver del navegador o de otra pantalla, se revisa el estado.
  const reload = conns.reload;
  useFocusEffect(
    useCallback(() => {
      void reload({ silent: true });
    }, [reload]),
  );
  const connected =
    conns.data?.items.find((c) => c.provider === PROVIDER)?.state === "active";
  const footer = toolsFooter(connected);

  return (
    <SafeAreaView style={ui.page}>
      <DemoBanner />
      <BrandBar />
      <ScrollView contentContainerStyle={s.wrap}>
        <Text style={s.h1} accessibilityRole="header">
          {TOOLS_COPY.title}
        </Text>
        <Text style={s.lead}>{TOOLS_COPY.lead}</Text>

        <Text style={s.section} accessibilityRole="header">
          {TOOLS_COPY.section}
        </Text>
        <View style={s.group}>
          <GoogleRow
            connected={connected}
            loading={conns.loading}
            onConnected={() => void reload({ silent: true })}
          />
          <OutlookRow />
        </View>
        <View style={s.footer}>
          <Button
            label={footer.label}
            kind={footer.kind}
            busy={leaving}
            onPress={() => {
              setLeaving(true);
              void onboarding.toListo().finally(() => setLeaving(false));
            }}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const s = themed(() =>
  StyleSheet.create({
    bar: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      minHeight: 52,
      paddingHorizontal: 24,
      paddingTop: 4,
      width: "100%",
      maxWidth: 520,
      alignSelf: "center",
    },
    wordmark: { flexDirection: "row", alignItems: "flex-end" },
    brand: {
      color: colors.ink,
      fontSize: 19,
      fontWeight: "800",
      letterSpacing: -0.4,
    },
    brandDot: {
      width: 5,
      height: 5,
      borderRadius: 3,
      backgroundColor: colors.accent,
      marginLeft: 3,
      marginBottom: 6,
    },
    wrap: {
      flexGrow: 1,
      paddingHorizontal: 24,
      paddingTop: 32,
      paddingBottom: 40,
      width: "100%",
      maxWidth: 520,
      alignSelf: "center",
    },
    h1: {
      color: colors.ink,
      fontSize: 32,
      lineHeight: 38,
      fontWeight: "700",
      letterSpacing: -0.6,
    },
    lead: {
      color: colors.ink2,
      fontSize: 16,
      lineHeight: 23,
      marginTop: 12,
    },
    section: {
      color: colors.ink2,
      fontSize: 15,
      fontWeight: "600",
      marginTop: 40,
      marginBottom: 10,
    },
    group: {
      backgroundColor: colors.surface,
      borderColor: colors.line,
      borderWidth: 1,
      borderRadius: radius.surface,
      overflow: "hidden",
    },
    rowWrap: { paddingBottom: 2 },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      minHeight: 64,
      paddingVertical: 12,
      paddingHorizontal: 14,
    },
    sep: { borderTopWidth: 1, borderTopColor: colors.line },
    icon: {
      width: 38,
      height: 38,
      borderRadius: 12,
      backgroundColor: colors.surface2,
      alignItems: "center",
      justifyContent: "center",
    },
    off: { opacity: 0.7 },
    body: { flex: 1, gap: 2 },
    name: { color: colors.ink, fontSize: 16, fontWeight: "600" },
    nameOff: { color: colors.ink2 },
    help: { color: colors.ink2, fontSize: 14, lineHeight: 19 },
    action: { minWidth: 44, alignItems: "flex-end" },
    demo: {
      borderColor: colors.line,
      borderWidth: 1,
      borderRadius: 12,
      padding: 12,
      gap: 8,
      marginHorizontal: 14,
      marginBottom: 12,
    },
    demoTitle: { color: colors.ink2, fontSize: 13, fontWeight: "600" },
    demoRow: { flexDirection: "row", gap: 8 },
    demoBtn: { flex: 1 },
    error: {
      color: colors.danger,
      fontSize: 15,
      lineHeight: 21,
      paddingHorizontal: 14,
      paddingBottom: 12,
    },
    footer: { marginTop: 32 },
  }),
);
