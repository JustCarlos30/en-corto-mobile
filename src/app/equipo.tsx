// «Tu equipo»: los agentes de la landing y qué hace cada uno. En el backend es
// un solo asistente con herramientas y pasos de plan distintos; los nombres
// sirven para saber quién propone cada cosa. Nada de aquí es actividad en vivo.
import { router } from "expo-router";
import { ScrollView, StyleSheet, View } from "react-native";
import { AGENTS } from "../lib/agents";
import { colors, themed } from "../theme/tokens";
import { AgentAvatar } from "../ui/AgentAvatar";
import { Button, Card, Title, ui } from "../ui/kit";
import { Text } from "../ui/Text";

export default function Equipo() {
  return (
    <ScrollView style={ui.page} contentContainerStyle={ui.pad}>
      <Title sub="En Corto es uno solo. Estos nombres te dicen quién propone cada cosa que aprobarás.">
        Tu equipo
      </Title>
      <View style={ui.gapM}>
        {AGENTS.map((a) => (
          <Card key={a.id} style={s.card}>
            <View style={s.head}>
              <AgentAvatar id={a.id} size={56} />
              <View style={ui.grow}>
                <Text style={ui.strong}>{a.name}</Text>
                {!a.ai ? (
                  <Text style={s.notAi}>No es inteligencia artificial</Text>
                ) : null}
              </View>
            </View>
            <Text style={ui.ink}>{a.does}</Text>
            <View style={s.never}>
              <Text style={s.neverTitle}>Lo que no hace</Text>
              <Text style={ui.ink2}>{a.never}</Text>
            </View>
          </Card>
        ))}
      </View>
      <Card style={s.alma}>
        <Text style={ui.strong}>El alma de tu equipo</Text>
        <Text style={ui.ink2}>
          Elige la voz, el trato y las reglas con las que redacta y propone tu
          equipo.
        </Text>
        <Button
          label="Definir el alma"
          kind="secondary"
          compact
          onPress={() => router.push("/alma")}
        />
      </Card>
      <Text style={s.foot}>
        Todo lo que mueve dinero o le escribe a un paciente lo apruebas tú.
      </Text>
    </ScrollView>
  );
}

const s = themed(() =>
  StyleSheet.create({
    card: { gap: 10 },
    alma: { gap: 10, marginTop: 12, alignItems: "flex-start" },
    head: { flexDirection: "row", alignItems: "center", gap: 14 },
    notAi: { color: colors.accentText, fontSize: 13, fontWeight: "600" },
    never: {
      borderTopColor: colors.line,
      borderTopWidth: 1,
      paddingTop: 10,
      gap: 2,
    },
    neverTitle: {
      color: colors.ink3,
      fontSize: 12,
      fontWeight: "600",
      letterSpacing: 0.5,
      textTransform: "uppercase",
    },
    foot: {
      color: colors.ink3,
      fontSize: 13,
      marginTop: 20,
      textAlign: "center",
    },
  }),
);
