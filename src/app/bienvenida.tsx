// «Listo»: la única bienvenida, justo después del alta y una sola vez por cuenta
// (state/onboarding.ts). El estado de la CLABE en una línea (BankCard), cobrar
// la primera consulta (agrega al paciente y abre el chat con el cobro escrito),
// conectar Google Calendar con el flujo de siempre e ir al chat.
import { router } from "expo-router";
import { ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api } from "../api/client";
import { call } from "../api/errors";
import { useApi } from "../hooks/useApi";
import { useCalendarConnect } from "../hooks/useCalendarConnect";
import { firstName } from "../lib/signup-steps";
import { WELCOME_COPY } from "../lib/welcome-copy";
import { onboarding } from "../state/onboarding";
import { colors, themed } from "../theme/tokens";
import { AgentAvatar } from "../ui/AgentAvatar";
import { BankCard } from "../ui/BankCard";
import { Button, Chip, ui } from "../ui/kit";
import { DemoBanner } from "../ui/rows";
import { Text } from "../ui/Text";

const PROVIDER = "google-calendar";

function Calendar() {
  const conns = useApi(() => call(api.GET("/connections")), []);
  const connect = useCalendarConnect(() => void conns.reload({ silent: true }));
  const cal = conns.data?.items.find((c) => c.provider === PROVIDER);
  if (!conns.data?.available || !cal) return null;

  if (cal.state === "active")
    return (
      <View
        style={s.connected}
        accessible
        accessibilityLabel={WELCOME_COPY.calendarConnected}
        accessibilityLiveRegion="polite"
      >
        <Text style={s.connectedText}>Google Calendar</Text>
        <Text style={s.dot}>·</Text>
        <View>
          <Chip label="Conectado" tone="ok" />
        </View>
      </View>
    );

  const failed =
    connect.outcome && connect.outcome.kind !== "connected"
      ? connect.outcome.kind === "already"
        ? null
        : connect.outcome.message
      : null;

  return (
    <View style={s.block}>
      <Button
        label={WELCOME_COPY.calendar}
        kind="secondary"
        hint="Abre una ventana segura para autorizar con Google"
        onPress={() => void connect.start(PROVIDER)}
        busy={connect.busy && !connect.demoPending}
        disabled={connect.demoPending}
      />
      <Text style={s.line}>{WELCOME_COPY.calendarLine}</Text>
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

export default function Bienvenida() {
  const me = useApi(() => call(api.GET("/me")), []);
  const name = me.data?.profile?.name;

  async function leave(go: () => void) {
    await onboarding.finish();
    go();
  }

  return (
    <SafeAreaView style={ui.page}>
      <DemoBanner />
      <ScrollView contentContainerStyle={s.wrap}>
        <AgentAvatar id="en-corto" size={56} />
        <Text style={s.h1} accessibilityRole="header">
          {WELCOME_COPY.title(name ? firstName(name) : undefined)}
        </Text>
        <BankCard bare manage={false} />

        <View style={s.main}>
          <Button
            label={WELCOME_COPY.primary}
            onPress={() =>
              void leave(() =>
                router.replace({
                  pathname: "/paciente/nuevo",
                  params: { cobrar: "1" },
                }),
              )
            }
          />
        </View>

        <Calendar />

        <Button
          label={WELCOME_COPY.toChat}
          kind="ghost"
          onPress={() => void leave(() => router.replace("/chat"))}
          style={s.link}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const s = themed(() =>
  StyleSheet.create({
    wrap: {
      flexGrow: 1,
      paddingHorizontal: 24,
      paddingTop: 48,
      paddingBottom: 40,
      gap: 16,
      width: "100%",
      maxWidth: 520,
      alignSelf: "center",
    },
    h1: {
      color: colors.ink,
      fontSize: 34,
      lineHeight: 40,
      fontWeight: "700",
      letterSpacing: -0.7,
      marginTop: 8,
    },
    main: { marginTop: 20 },
    block: { gap: 8 },
    line: { color: colors.ink2, fontSize: 15, lineHeight: 21 },
    connected: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingVertical: 8,
    },
    connectedText: { color: colors.ink, fontSize: 17, fontWeight: "600" },
    dot: { color: colors.ink3, fontSize: 17 },
    error: { color: colors.danger, fontSize: 15, lineHeight: 21 },
    demo: {
      borderColor: colors.line,
      borderWidth: 1,
      borderRadius: 12,
      padding: 12,
      gap: 8,
    },
    demoTitle: { color: colors.ink2, fontSize: 13, fontWeight: "600" },
    demoRow: { flexDirection: "row", gap: 8 },
    demoBtn: { flex: 1 },
    link: { alignSelf: "center", marginTop: 4 },
  }),
);
