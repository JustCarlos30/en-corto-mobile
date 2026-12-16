// Aviso de una línea cuando aún no se puede cobrar (GET /me → canCharge:
// false): la CLABE no está activa en pey y el servidor exige CLABE propia.
// Al tocarlo lleva a Ajustes, donde está el estado de la CLABE.
import { router } from "expo-router";
import { StyleSheet } from "react-native";
import { chargeBlockedText } from "../lib/bank";
import { useVocab } from "../state/business";
import { colors, themed } from "../theme/tokens";
import { Card } from "./kit";
import { Text } from "./Text";

export function ChargeBlockedNotice() {
  const v = useVocab();
  const text = chargeBlockedText(v.clients);
  return (
    <Card
      onPress={() => router.push("/ajustes")}
      label={`${text} Ver el estado de tu CLABE`}
      style={s.card}
    >
      <Text style={s.title}>Por ahora solo confirmo asistencia</Text>
      <Text style={s.body}>{text}</Text>
    </Card>
  );
}

const s = themed(() =>
  StyleSheet.create({
    card: { marginHorizontal: 20, marginBottom: 8, gap: 4 },
    title: { color: colors.ink, fontWeight: "600" },
    body: { color: colors.ink3 },
  }),
);
