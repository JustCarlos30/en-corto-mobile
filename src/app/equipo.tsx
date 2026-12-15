// «Tu equipo»: los agentes de la landing y qué hace cada uno. En el backend es
// un solo asistente con herramientas y pasos de plan distintos; los nombres
// sirven para saber quién propone cada cosa. Nada de aquí es actividad en vivo.
import { ScrollView, StyleSheet, View } from "react-native";
import { AGENTS } from "../lib/agents";
import { colors } from "../theme/tokens";
import { AgentAvatar } from "../ui/AgentAvatar";
import { Card, Title, ui } from "../ui/kit";
import { Text } from "../ui/Text";

export default function Equipo() {
  return (
    <ScrollView style={ui.page} contentContainerStyle={ui.pad}>
      <Title sub="En Corto es un solo asistente. Estos nombres te dicen quién propone cada cosa que aprobarás.">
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
      <Text style={s.foot}>
        Todo lo que mueve dinero o le escribe a un paciente lo apruebas tú.
      </Text>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  card: { gap: 10 },
  head: { flexDirection: "row", alignItems: "center", gap: 14 },
  notAi: { color: colors.accent, fontSize: 13, fontWeight: "600" },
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
});
