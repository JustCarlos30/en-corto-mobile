import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { api } from "../../api/client";
import { call, callWithStatus, errorMessage } from "../../api/errors";
import type { Charge } from "../../api/types";
import { useApi } from "../../hooks/useApi";
import { cap } from "../../lib/business";
import { canCancel, cancelQuestion } from "../../lib/cancel-charge";
import { formatDateTime, formatMoney, maskedPhone } from "../../lib/format";
import { chargeSettled, pollUntil } from "../../lib/settle";
import { useVocab } from "../../state/business";
import { useAppEvents } from "../../state/events";
import { colors, themed } from "../../theme/tokens";
import { AgentAvatar } from "../../ui/AgentAvatar";
import {
  Button,
  Card,
  ErrorBox,
  KV,
  Loading,
  StatusChip,
  ui,
} from "../../ui/kit";
import { ChargeActions } from "../../ui/QuickActions";
import { Text } from "../../ui/Text";

const ATTENDANCE: Record<Charge["attendance"], string> = {
  scheduled: "Agendada",
  attended: "Asistió",
  missed: "No asistió",
  cancelled: "Cita cancelada",
};

export default function CobroDetalle() {
  // `cancelar=1`: llega desde un aviso y deja abierta la confirmación.
  const { id, cancelar } = useLocalSearchParams<{
    id: string;
    cancelar?: string;
  }>();
  const v = useVocab();
  const charge = useApi(
    () => call(api.GET("/charges/{id}", { params: { path: { id } } })),
    [id],
  );
  const [confirming, setConfirming] = useState(cancelar === "1");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Cancelación en cola (202): el worker la hará y llegará `charge.updated`. */
  const [queued, setQueued] = useState(false);
  const poll = useRef<AbortController | null>(null);

  const status = charge.data?.status;
  useEffect(() => {
    if (queued && status && chargeSettled(status)) {
      poll.current?.abort();
      setQueued(false);
    }
  }, [queued, status]);
  useEffect(() => () => poll.current?.abort(), []);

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
      const r = await callWithStatus(
        api.POST("/charges/{id}/cancel", { params: { path: { id } } }),
      );
      charge.setData(() => r.data);
      setConfirming(false);
      if (r.status === 202 && !chargeSettled(r.data.status)) {
        setQueued(true);
        poll.current?.abort();
        const ctl = new AbortController();
        poll.current = ctl;
        void pollUntil(
          () => call(api.GET("/charges/{id}", { params: { path: { id } } })),
          (c) => chargeSettled(c.status),
          { signal: ctl.signal },
        ).then(({ value, settled }) => {
          if (ctl.signal.aborted) return;
          if (value) charge.setData(() => value);
          setQueued(false);
          if (!settled)
            setError(
              "La cancelación sigue en proceso. Te avisamos cuando termine.",
            );
        });
      }
    } catch (e) {
      // 404/409: el motivo del servidor tal cual.
      setError(errorMessage(e));
      setConfirming(false);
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
          tintColor={colors.accentText}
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
        <StatusChip status={c.status} attendanceOnly={c.attendanceOnly} />
        {verified && c.verifiedAt ? (
          <View style={s.signed}>
            <AgentAvatar id="banco" size={30} background={colors.bg} />
            <Text style={s.verified}>
              Lo confirmó El Banco el {formatDateTime(c.verifiedAt)}
            </Text>
          </View>
        ) : (
          <Text style={ui.ink2}>
            Todavía no hay confirmación del banco. Una captura o un «ya pagué»
            no cuenta.
          </Text>
        )}
      </View>

      <Card>
        <KV
          k={cap(v.client)}
          v={
            c.patient.id ? (
              <Text
                style={s.link}
                accessibilityRole="link"
                onPress={() => router.push(`/paciente/${c.patient.id}`)}
              >
                {c.patient.alias}
              </Text>
            ) : (
              // Ya no está en el directorio (id null en el contrato).
              <Text style={ui.ink}>{c.patient.alias}</Text>
            )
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

      <ChargeActions charge={c} />

      {error ? <ErrorBox message={error} /> : null}

      {queued ? (
        <View style={s.actions}>
          <Loading label="Cancelando… el cobro se actualiza en un momento." />
        </View>
      ) : canCancel(c) ? (
        confirming ? (
          <View style={s.actions}>
            <Text style={ui.ink} accessibilityRole="header">
              {cancelQuestion(formatMoney(c.amountMinor), c.patient.alias, c)}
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

const s = themed(() =>
  StyleSheet.create({
    wrap: { paddingTop: 16, gap: 16 },
    hero: { gap: 10, paddingVertical: 8 },
    amount: {
      color: colors.ink,
      fontSize: 44,
      fontWeight: "700",
      letterSpacing: -1,
      fontVariant: ["tabular-nums"],
    },
    signed: { flexDirection: "row", alignItems: "center", gap: 10 },
    verified: { color: colors.accentText, fontSize: 15, fontWeight: "600" },
    link: { color: colors.accentText, fontSize: 15, fontWeight: "600" },
    actions: { gap: 10 },
  }),
);
