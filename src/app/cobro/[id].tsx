import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { api } from "../../api/client";
import { call, errorMessage } from "../../api/errors";
import type { Charge } from "../../api/types";
import { useApi } from "../../hooks/useApi";
import { formatDateTime, formatMoney, maskedPhone } from "../../lib/format";
import { useAppEvents } from "../../state/events";
import { colors } from "../../theme/tokens";
import {
  Button,
  Card,
  ErrorBox,
  KV,
  Loading,
  StatusChip,
  ui,
} from "../../ui/kit";

const ATTENDANCE: Record<Charge["attendance"], string> = {
  scheduled: "Agendada",
  attended: "Asistió",
  missed: "No asistió",
  cancelled: "Cita cancelada",
};

/** El contrato rechaza (409) cancelar lo pagado, vencido o cancelado. */
const CLOSED: Charge["status"][] = [
  "verified",
  "expired",
  "cancelled",
  "rejected",
];

export default function CobroDetalle() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const charge = useApi(
    () => call(api.GET("/charges/{id}", { params: { path: { id } } })),
    [id],
  );
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useAppEvents(["charge.updated", "payment.verified"], (e) => {
    if (
      e.type === "reset" ||
      ("chargeId" in e.data && e.data.chargeId === id)
    ) {
      void charge.reload({ silent: true });
    }
  });

  async function cancel() {
    setBusy(true);
    setError(null);
    try {
      const updated = await call(
        api.POST("/charges/{id}/cancel", { params: { path: { id } } }),
      );
      charge.setData(() => updated);
      setConfirming(false);
    } catch (e) {
      setError(errorMessage(e));
      void charge.reload({ silent: true });
    } finally {
      setBusy(false);
    }
  }

  if (charge.loading)
    return (
      <View style={ui.page}>
        <Loading />
      </View>
    );
  if (!charge.data) {
    return (
      <View style={[ui.page, ui.pad, { paddingTop: 20 }]}>
        <ErrorBox
          message={charge.error ?? "No encontramos este cobro."}
          onRetry={() => charge.reload()}
        />
      </View>
    );
  }
  const c = charge.data;
  const verified = c.status === "verified";

  return (
    <ScrollView
      style={ui.page}
      contentContainerStyle={[ui.pad, s.wrap]}
      refreshControl={
        <RefreshControl
          refreshing={charge.refreshing}
          onRefresh={() => charge.reload()}
          tintColor={colors.accent}
        />
      }
    >
      <View style={s.hero}>
        <Text
          style={s.amount}
          accessibilityLabel={`Importe ${formatMoney(c.amountMinor)}`}
        >
          {formatMoney(c.amountMinor)}
        </Text>
        <StatusChip status={c.status} />
        {verified && c.verifiedAt ? (
          <Text style={s.verified}>
            Confirmado por el banco el {formatDateTime(c.verifiedAt)}
          </Text>
        ) : (
          <Text style={ui.ink2}>
            Todavía no hay confirmación del banco. Una captura o un «ya pagué»
            no cuenta.
          </Text>
        )}
      </View>

      <Card>
        <KV
          k="Paciente"
          v={
            <Text
              style={s.link}
              accessibilityRole="link"
              onPress={() => router.push(`/paciente/${c.patient.id}`)}
            >
              {c.patient.alias}
            </Text>
          }
        />
        <KV k="Teléfono" v={maskedPhone(c.patient.phoneLast4)} />
        <KV k="Concepto" v={c.concept} />
        <KV k="Cita" v={formatDateTime(c.appointmentAt)} />
        <KV k="Asistencia" v={ATTENDANCE[c.attendance]} />
        {c.totalMinor !== undefined && c.totalMinor !== c.amountMinor ? (
          <KV k="Total de la consulta" v={formatMoney(c.totalMinor)} />
        ) : null}
        {c.depositMinor ? (
          <KV k="Anticipo" v={formatMoney(c.depositMinor)} />
        ) : null}
        {c.payMethod ? (
          <KV
            k="Forma de cobro"
            v={c.payMethod === "push" ? "CoDi a su banco" : "Código QR"}
          />
        ) : null}
        <KV k="Creado" v={formatDateTime(c.createdAt)} />
        {c.approvedAt ? (
          <KV k="Aprobado" v={formatDateTime(c.approvedAt)} />
        ) : null}
        {c.expiresAt && !verified ? (
          <KV k="Vence" v={formatDateTime(c.expiresAt)} />
        ) : null}
      </Card>

      {error ? <ErrorBox message={error} /> : null}

      {!CLOSED.includes(c.status) ? (
        confirming ? (
          <View style={s.actions}>
            <Text style={ui.ink}>
              ¿Cancelar este cobro de {formatMoney(c.amountMinor)} a{" "}
              {c.patient.alias}?
            </Text>
            <Button
              label="Sí, cancelar cobro"
              kind="danger"
              onPress={cancel}
              busy={busy}
            />
            <Button
              label="No"
              kind="ghost"
              onPress={() => setConfirming(false)}
              disabled={busy}
            />
          </View>
        ) : (
          <View style={s.actions}>
            <Button
              label="Cancelar cobro"
              kind="secondary"
              onPress={() => setConfirming(true)}
            />
          </View>
        )
      ) : null}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  wrap: { paddingTop: 16, gap: 16 },
  hero: { gap: 10, paddingVertical: 8 },
  amount: {
    color: colors.ink,
    fontSize: 44,
    fontWeight: "700",
    letterSpacing: -1,
    fontVariant: ["tabular-nums"],
  },
  verified: { color: colors.accent, fontSize: 15, fontWeight: "600" },
  link: { color: colors.accent, fontSize: 15, fontWeight: "600" },
  actions: { gap: 10 },
});
