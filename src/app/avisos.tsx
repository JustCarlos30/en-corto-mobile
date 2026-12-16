// Avisos: qué pasa con tus clientes en WhatsApp. Se arma con los `patient.alert`
// (SSE y push), que solo traen ids. El backend NO guarda un historial de avisos,
// así que la lista de «En esta sesión» se vacía al cerrar la app. Lo que sí se
// puede reconstruir desde REST va aparte, en «Por atender»: los pedidos de
// cambio de cita por aprobar y los cobros que quedaron sin saber si llegaron.
import { router, useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { api } from "../api/client";
import { call } from "../api/errors";
import type { Charge } from "../api/types";
import { useApi } from "../hooks/useApi";
import {
  type AlertItem,
  alertText,
  needsAction,
  pendingFromRest,
  UNCONFIRMED_DRAFTS,
  unansweredActions,
} from "../lib/alerts";
import { formatDateTime, relativeAgo } from "../lib/format";
import { sortPending } from "../lib/plans";
import { alerts, useAlerts } from "../state/alerts";
import { useVocab } from "../state/business";
import { useAppEvents } from "../state/events";
import { colors, radius, themed } from "../theme/tokens";
import {
  Button,
  Card,
  Chip,
  Empty,
  ErrorBox,
  Loading,
  Section,
  Title,
  ui,
} from "../ui/kit";
import { Text } from "../ui/Text";

function openAlert(a: AlertItem) {
  if (a.planId)
    router.push({ pathname: "/planes", params: { plan: a.planId } });
  else router.push(`/cobro/${a.chargeId}`);
}

/** Deja `draft` escrito en el chat; ella lo manda. */
function DraftButton({
  label,
  draft,
  kind,
}: {
  label: string;
  draft: string;
  kind: "secondary" | "ghost";
}) {
  return (
    <Button
      label={label}
      kind={kind}
      compact
      hint="Deja el mensaje escrito en el chat; tú lo mandas"
      onPress={() =>
        router.push({
          pathname: "/chat",
          params: { draft, t: String(Date.now()) },
        })
      }
    />
  );
}

function AlertRow({ item }: { item: AlertItem }) {
  const charge = useApi(
    () =>
      call(
        api.GET("/charges/{id}", { params: { path: { id: item.chargeId } } }),
      ),
    [item.chargeId],
  );
  const c = charge.data;
  const v = useVocab();
  const text = alertText(
    item.kind,
    c?.patient.alias ?? item.alias,
    v.client,
    item.appointmentAt ?? c?.appointmentAt,
  );
  const unanswered =
    item.kind === "payment_unanswered" ? unansweredActions(c) : null;
  const unconfirmed = item.kind === "appointment_unconfirmed";
  const who = c
    ? `${c.patient.alias} · cita ${formatDateTime(c.appointmentAt)}`
    : charge.loading
      ? "Cargando…"
      : "Cita que ya no encuentro";
  const canWrite = !!c?.patient.id && needsAction(item.kind) && !item.planId;
  return (
    <Card
      onPress={() => openAlert(item)}
      label={`${text.title}. ${who}`}
      style={item.seen ? s.row : { ...s.row, ...s.unread }}
    >
      <View style={s.rowHead}>
        <Text style={s.title}>{text.title}</Text>
        <Chip
          label={
            item.planId
              ? "Por aprobar"
              : needsAction(item.kind)
                ? "Por atender"
                : "Aviso"
          }
          tone={text.tone}
        />
      </View>
      <Text style={ui.ink}>{who}</Text>
      <Text style={ui.ink2}>{text.hint}</Text>
      <Text style={ui.ink3}>{relativeAgo(item.at)}</Text>
      {unanswered?.remindDraft ? (
        <Button
          label="Recordarle"
          kind="secondary"
          compact
          hint="Deja el mensaje escrito en el chat; tú lo mandas"
          onPress={() =>
            router.push({
              pathname: "/chat",
              params: {
                draft: unanswered.remindDraft as string,
                t: String(Date.now()),
              },
            })
          }
        />
      ) : null}
      {unconfirmed ? (
        <>
          <DraftButton
            label="Recuérdale"
            draft={UNCONFIRMED_DRAFTS.remind}
            kind="secondary"
          />
          <DraftButton
            label="Liberar el espacio"
            draft={UNCONFIRMED_DRAFTS.release}
            kind="secondary"
          />
          <DraftButton
            label="Dejarla así"
            draft={UNCONFIRMED_DRAFTS.keep}
            kind="ghost"
          />
        </>
      ) : null}
      {unanswered?.cancel ? (
        <Button
          label="Cancelar cobro"
          kind="ghost"
          compact
          hint="Te pide confirmar antes de cancelar"
          onPress={() =>
            router.push({
              pathname: "/cobro/[id]",
              params: { id: item.chargeId, cancelar: "1" },
            })
          }
        />
      ) : null}
      {canWrite && c?.patient.id ? (
        <Button
          label="Escribirle"
          kind="secondary"
          compact
          hint="Prepara un mensaje que tú apruebas"
          onPress={() =>
            router.push({
              pathname: "/accion",
              params: {
                kind: "mensaje",
                chargeId: c.id,
                patientId: c.patient.id as string,
                alias: c.patient.alias,
              },
            })
          }
        />
      ) : null}
    </Card>
  );
}

function ChargeToReview({ charge }: { charge: Charge }) {
  return (
    <Card
      onPress={() => router.push(`/cobro/${charge.id}`)}
      label={`${charge.patient.alias}: confirmando con el banco`}
      style={s.row}
    >
      <View style={s.rowHead}>
        <Text style={s.title}>Confirmando con el banco</Text>
        <Chip label="Confirmando" tone="wait" />
      </View>
      <Text style={ui.ink}>
        {charge.patient.alias} · cita {formatDateTime(charge.appointmentAt)}
      </Text>
      <Text style={ui.ink2}>
        Si tu cliente paga, te aviso. Si no, vence solo en unos minutos; no lo
        repitas mientras tanto.
      </Text>
    </Card>
  );
}

export default function Avisos() {
  const feed = useAlerts();
  const plans = useApi(
    () =>
      call(
        api.GET("/plans", {
          params: { query: { status: "pending", limit: 50 } },
        }),
      ),
    [],
  );
  const unknown = useApi(
    () =>
      call(
        api.GET("/charges", {
          params: { query: { status: "unknown", limit: 50 } },
        }),
      ),
    [],
  );

  // Al salir, lo que se vio ya no cuenta como sin leer.
  useFocusEffect(
    useCallback(() => {
      return () => alerts.markSeen();
    }, []),
  );
  useAppEvents(
    ["plan.created", "plan.updated", "charge.updated", "patient.alert"],
    () => {
      void plans.reload({ silent: true });
      void unknown.reload({ silent: true });
    },
  );

  const rest = pendingFromRest(
    plans.data?.items ?? [],
    unknown.data?.items ?? [],
    Date.now(),
  );
  const requests = sortPending(rest.moveRequests);
  const todo = requests.length + rest.unknownCharges.length;
  // Un pedido que ya sale arriba (por REST, aprobable) no se repite en la sesión.
  const shown = feed.filter(
    (a) => !(a.planId && requests.some((p) => p.id === a.planId)),
  );

  return (
    <ScrollView
      style={ui.page}
      contentContainerStyle={ui.pad}
      refreshControl={
        <RefreshControl
          refreshing={plans.refreshing}
          onRefresh={() => {
            void plans.reload();
            void unknown.reload({ silent: true });
          }}
          tintColor={colors.accentText}
        />
      }
    >
      <Title sub="Lo que pasa con tus clientes en WhatsApp: pagos, mensajes y cambios de cita.">
        Avisos
      </Title>

      <Section title="Por atender">
        {plans.loading || unknown.loading ? (
          <Loading />
        ) : plans.error || unknown.error ? (
          <ErrorBox
            message={(plans.error ?? unknown.error) as string}
            onRetry={() => {
              void plans.reload();
              void unknown.reload();
            }}
          />
        ) : todo === 0 ? (
          <Empty
            title="Nada por atender."
            text="Aquí salen los cambios de cita que pidieron tus clientes y los cobros que hay que revisar."
          />
        ) : (
          <View style={ui.gapM}>
            {requests.map((p) => (
              <Card
                key={p.id}
                onPress={() =>
                  router.push({ pathname: "/planes", params: { plan: p.id } })
                }
                label={`Pedido de tu cliente. ${p.steps[0]?.summary ?? ""}`}
                style={s.row}
              >
                <View style={s.rowHead}>
                  <Text style={s.title}>Quiere cambiar su cita</Text>
                  <Chip label="Por aprobar" tone="wait" />
                </View>
                <Text style={ui.ink}>{p.steps[0]?.summary}</Text>
                <Text style={ui.ink2}>Toca para aprobarlo o rechazarlo.</Text>
              </Card>
            ))}
            {rest.unknownCharges.map((c) => (
              <ChargeToReview key={c.id} charge={c} />
            ))}
          </View>
        )}
      </Section>

      <Section title="En esta sesión">
        {shown.length === 0 ? (
          <Empty
            title="Todavía no ha llegado ningún aviso."
            text="Aquí aparece lo que tus clientes hagan mientras tengas la app abierta. No es un historial: al cerrar la app esta lista se vacía. Lo pendiente de arriba se lee siempre de tus datos."
          />
        ) : (
          <View style={ui.gapM}>
            {shown.map((a) => (
              <AlertRow key={a.id} item={a} />
            ))}
            <Text style={s.foot}>
              Esta lista guarda lo que llegó con la app abierta; no es un
              historial completo.
            </Text>
          </View>
        )}
      </Section>
    </ScrollView>
  );
}

const s = themed(() =>
  StyleSheet.create({
    row: { gap: 6 },
    unread: { borderColor: colors.accent },
    rowHead: {
      flexDirection: "row",
      alignItems: "flex-start",
      justifyContent: "space-between",
      gap: 10,
    },
    title: { color: colors.ink, fontSize: 17, fontWeight: "600", flex: 1 },
    foot: {
      color: colors.ink3,
      fontSize: 13,
      textAlign: "center",
      borderRadius: radius.pill,
    },
  }),
);
