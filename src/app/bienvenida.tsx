// La plática sigue después del alta: El Banco cuenta cómo va el registro de la
// CLABE (BankCard, el estado real de GET /me), La Agenda ofrece conectar Google
// Calendar (CalendarCard, el flujo real de conexiones) y En Corto ofrece definir
// el alma. Todo es opcional y también está en Más → Conectores.
import { router } from "expo-router";
import { ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api } from "../api/client";
import { call } from "../api/errors";
import { useApi } from "../hooks/useApi";
import { firstName } from "../lib/onboarding-chat";
import { onboarding } from "../state/onboarding";
import { colors, themed } from "../theme/tokens";
import { BankCard } from "../ui/BankCard";
import { CalendarCard } from "../ui/CalendarCard";
import { BotLine } from "../ui/ChatLines";
import { Button, ui } from "../ui/kit";
import { DemoBanner } from "../ui/rows";
import { Text } from "../ui/Text";

export default function Bienvenida() {
  const me = useApi(() => call(api.GET("/me")), []);
  const name = me.data?.profile?.name;
  function done() {
    onboarding.finish();
    router.replace("/chat");
  }
  return (
    <SafeAreaView style={ui.page}>
      <DemoBanner />
      <ScrollView contentContainerStyle={s.list}>
        <BotLine
          from="en-corto"
          text={`¡Tu cuenta está lista${name ? `, ${firstName(name)}` : ""}! Faltan dos cosas para que tu equipo trabaje completo. Las dos son opcionales.`}
        />
        <BotLine
          from="banco"
          text="Estoy registrando tu CLABE con el banco para cobrar con CoDi. Toma unos minutos y no tienes que esperar aquí: te aviso cómo va."
        >
          <View style={s.card}>
            <BankCard />
          </View>
        </BotLine>
        <BotLine
          from="agenda"
          text="¿Conectamos tu Google Calendar? Así sé quién tiene cita y agendo lo que apruebes. Se abre una ventana segura de Google; nunca vemos tu contraseña."
        >
          <View style={s.card}>
            <CalendarCard />
          </View>
        </BotLine>
        <BotLine
          from="en-corto"
          text="Por último: ¿cómo quieres que le hablemos a tus pacientes? Si no eliges, uso voz cercana y les hablo de tú."
        >
          <Button
            label="Definir el alma de tu equipo"
            kind="secondary"
            compact
            onPress={() => router.push("/alma")}
          />
        </BotLine>
        <View style={s.footer}>
          <Button label="Listo, ir al chat" onPress={done} />
          <Text style={s.note}>
            Puedes saltarte esto: todo sigue en Más → Conectores.
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const s = themed(() =>
  StyleSheet.create({
    list: { padding: 16, gap: 16, paddingBottom: 32 },
    card: { alignSelf: "stretch" },
    footer: { marginTop: 12, gap: 10 },
    note: { color: colors.ink3, fontSize: 13, textAlign: "center" },
  }),
);
