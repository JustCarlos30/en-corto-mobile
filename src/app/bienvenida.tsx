// La bienvenida después del alta, una sola vez por cuenta (state/onboarding.ts),
// en dos fases de esta misma ruta: «Conecta tus herramientas» (ui/ToolsStep,
// opcional) y «Listo». La fase se guarda en el teléfono, así que la vuelta de
// Google (que puede volver a montar esta ruta) cae en la fase donde iba.
//
// «Listo»: el estado de la CLABE en una línea (BankCard), cobrar la primera
// consulta (agrega al paciente y abre el chat con el cobro escrito) e ir al
// chat. Si no conectó su agenda, una línea recuerda que está en Conectores.
import { router } from "expo-router";
import { ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api } from "../api/client";
import { call } from "../api/errors";
import { useApi } from "../hooks/useApi";
import { firstName } from "../lib/signup-steps";
import { showAgendaReminder, WELCOME_COPY } from "../lib/welcome-copy";
import { onboarding, useWelcomePhase } from "../state/onboarding";
import { colors, themed } from "../theme/tokens";
import { AgentAvatar } from "../ui/AgentAvatar";
import { BankCard } from "../ui/BankCard";
import { Button, ui } from "../ui/kit";
import { DemoBanner } from "../ui/rows";
import { Text } from "../ui/Text";
import { ToolsStep } from "../ui/ToolsStep";

const PROVIDER = "google-calendar";

function Listo() {
  const me = useApi(() => call(api.GET("/me")), []);
  const conns = useApi(() => call(api.GET("/connections")), []);
  const name = me.data?.profile?.name;
  const connected =
    conns.data?.items.find((c) => c.provider === PROVIDER)?.state === "active";
  // Mientras se lee el estado no se muestra; si no se pudo leer, se recuerda.
  const reminder =
    !conns.loading && (conns.error != null || showAgendaReminder(connected));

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

        <Button
          label={WELCOME_COPY.toChat}
          kind="ghost"
          onPress={() => void leave(() => router.replace("/chat"))}
          style={s.link}
        />

        {reminder ? (
          <View style={s.reminder}>
            <Text style={s.reminderText}>
              {WELCOME_COPY.reminder.before}
              <Text
                style={s.reminderLink}
                accessibilityRole="link"
                onPress={() =>
                  void leave(() => {
                    router.replace("/chat");
                    router.push("/conectores");
                  })
                }
              >
                {WELCOME_COPY.reminder.link}
              </Text>
              {WELCOME_COPY.reminder.after}
            </Text>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

export default function Bienvenida() {
  const phase = useWelcomePhase();
  return phase === "herramientas" ? <ToolsStep /> : <Listo />;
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
    link: { alignSelf: "center", marginTop: 4 },
    reminder: { minHeight: 44, justifyContent: "center", marginTop: -8 },
    reminderText: {
      color: colors.ink2,
      fontSize: 14,
      lineHeight: 20,
      textAlign: "center",
    },
    reminderLink: {
      color: colors.ink,
      fontWeight: "600",
      textDecorationLine: "underline",
    },
  }),
);
