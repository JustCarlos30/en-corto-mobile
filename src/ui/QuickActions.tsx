// Acciones rápidas junto a una cita o un paciente. Cobrar, recordar y marcar
// asistencia arman un plan estructurado (POST /plans) en la pantalla de acción;
// reagendar no tiene paso estructurado en el contrato, así que deja un mensaje
// prellenado en el chat para que ella lo complete y lo mande.
import { router } from "expo-router";
import { StyleSheet, View } from "react-native";
import type { Charge } from "../api/types";
import {
  chargeActions,
  QUICK_LABEL,
  type QuickKind,
  rescheduleDraft,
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
        pathname: "/chat",
        params: { draft: rescheduleDraft(charge), t: String(Date.now()) },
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
            hint={
              k === "reagendar"
                ? "Deja un mensaje listo en el chat para que lo completes"
                : "Arma un plan que tú apruebas"
            }
            onPress={() => run(k, charge)}
          />
        ))}
      </View>
    </Section>
  );
}

const s = StyleSheet.create({ list: { gap: 10 } });
