// Después del alta: tres pasos opcionales en una sola pantalla. Los tres también
// están en Ajustes; aquí solo se ofrecen una vez para que la cuenta quede lista.
import { router } from "expo-router";
import { ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { onboarding } from "../state/onboarding";
import { colors } from "../theme/tokens";
import { BankCard } from "../ui/BankCard";
import { CalendarCard } from "../ui/CalendarCard";
import { Button, Section, Title, ui } from "../ui/kit";
import { DemoBanner } from "../ui/rows";
import { Text } from "../ui/Text";

export default function Bienvenida() {
  function done() {
    onboarding.finish();
    router.replace("/");
  }
  return (
    <SafeAreaView style={ui.page}>
      <DemoBanner />
      <ScrollView contentContainerStyle={[ui.pad, s.wrap]}>
        <Title sub="Faltan tres cosas para dejar tu equipo listo. Las tres son opcionales y las encuentras después en Ajustes.">
          Tu cuenta está lista
        </Title>

        <Section title="1 · Tu cuenta bancaria">
          <Text style={ui.ink2}>
            Aquí llegan tus cobros CoDi. Registrarla con el banco toma unos
            minutos y no tienes que esperar aquí.
          </Text>
          <BankCard />
        </Section>

        <Section title="2 · Tu calendario">
          <Text style={ui.ink2}>
            Conecta Google Calendar para que sepa quién tiene cita. Se abre una
            ventana segura de Google; En Corto nunca ve tu contraseña.
          </Text>
          <CalendarCard />
        </Section>

        <Section title="3 · El alma de tu equipo">
          <Text style={ui.ink2}>
            Elige cómo habla tu equipo con tus pacientes: voz, trato y tus
            reglas de trabajo. Si no lo haces, usa voz cercana y trata de tú a
            tus pacientes.
          </Text>
          <Button
            label="Definir el alma"
            kind="secondary"
            onPress={() => router.push("/alma")}
          />
        </Section>

        <View style={s.footer}>
          <Button label="Ir a Hoy" onPress={done} />
          <Text style={s.note}>
            Puedes saltarte esto: nada se pierde, sigue en Ajustes.
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  wrap: { paddingTop: 12 },
  footer: { marginTop: 28, gap: 10 },
  note: { color: colors.ink3, fontSize: 13, textAlign: "center" },
});
