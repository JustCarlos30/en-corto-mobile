// Avisos de cobro arriba del chat. Los dos llevan a Ajustes, donde está el
// estado de la CLABE, y nunca salen juntos (lib/bank.ts, chargeNotice):
// - «Por ahora solo confirmo asistencia» (GET /me → canCharge: false): la CLABE
//   no está activa en pey y el servidor exige CLABE propia.
// - «Estás en modo prueba»: la CLABE no está activa pero el servidor sí cobra,
//   a una cuenta de prueba de En Corto. Con `rechazada`, primero el rechazo.
import { router } from "expo-router";
import { StyleSheet } from "react-native";
import type { BankStatus } from "../api/types";
import { chargeBlockedText, chargeNotice, TEST_MODE_COPY } from "../lib/bank";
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

export function TestModeNotice({ rejected }: { rejected?: boolean }) {
  const main = `${TEST_MODE_COPY.title}. ${TEST_MODE_COPY.body}`;
  const said = rejected
    ? `${TEST_MODE_COPY.rejectedTitle}. ${TEST_MODE_COPY.rejected} ${main}`
    : main;
  return (
    <Card
      onPress={() => router.push("/ajustes")}
      label={`${said} Ver el estado de tu CLABE`}
      style={s.card}
    >
      {rejected ? (
        <>
          <Text style={s.title}>{TEST_MODE_COPY.rejectedTitle}</Text>
          <Text style={s.body}>{TEST_MODE_COPY.rejected}</Text>
        </>
      ) : null}
      <Text style={rejected ? [s.title, s.after] : s.title}>
        {TEST_MODE_COPY.title}
      </Text>
      <Text style={s.body}>{TEST_MODE_COPY.body}</Text>
    </Card>
  );
}

/** El aviso que toca según el banco y `canCharge`, o nada. */
export function ChargeNotice({
  bank,
  canCharge,
}: {
  bank: BankStatus | "none" | null;
  canCharge: boolean | null;
}) {
  const kind = chargeNotice(bank, canCharge);
  if (kind === "blocked") return <ChargeBlockedNotice />;
  if (kind === "test") return <TestModeNotice />;
  if (kind === "test-rejected") return <TestModeNotice rejected />;
  return null;
}

const s = themed(() =>
  StyleSheet.create({
    card: { marginHorizontal: 20, marginBottom: 8, gap: 4 },
    title: { color: colors.ink, fontWeight: "600" },
    after: { marginTop: 6 },
    body: { color: colors.ink3 },
  }),
);
