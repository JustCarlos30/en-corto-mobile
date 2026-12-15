// Acciones rápidas junto a una cita o un paciente. Todas arman un plan
// estructurado (POST /plans) en la pantalla de acción y ahí mismo se aprueba:
// cobrar, recordar, marcar asistencia, reagendar (`Mover`) y escribirle al
// paciente (`Mensaje`).
import { router } from "expo-router";
import { StyleSheet, View } from "react-native";
import type { Charge } from "../api/types";
import {
  chargeActions,
  QUICK_LABEL,
  type QuickKind,
} from "../lib/quick-actions";
import { Button, Section } from "./kit";

function run(kind: QuickKind, charge: Charge) {
  const base = { alias: charge.patient.alias, chargeId: charge.id };
  switch (kind) {
    case "cobrar":
      router.push({
        pathname: "/accion",
        params: {
          kind,
          alias: charge.patient.alias,
          amountMinor: String(charge.amountMinor),
          concept: charge.concept,
        },
      });
      return;
    case "recordar":
    case "asistencia":
      router.push({ pathname: "/accion", params: { kind, ...base } });
      return;
    case "reagendar":
      router.push({
        pathname: "/accion",
        params: { kind: "mover", ...base },
      });
      return;
    case "mensaje":
      router.push({
        pathname: "/accion",
        params: {
          kind: "mensaje",
          ...base,
          patientId: charge.patient.id ?? "",
        },
      });
  }
}

/** Botones de lo que se puede hacer con esta cita; nada si no hay nada útil. */
export function ChargeActions({ charge }: { charge: Charge }) {
  const kinds = chargeActions(charge);
  if (kinds.length === 0) return null;
  return (
    <Section title="Acciones">
      <View style={s.list}>
        {kinds.map((k) => (
          <Button
            key={k}
            label={QUICK_LABEL[k]}
            kind="secondary"
            hint="Arma un plan que tú apruebas"
            onPress={() => run(k, charge)}
          />
        ))}
      </View>
    </Section>
  );
}

const s = StyleSheet.create({ list: { gap: 10 } });
