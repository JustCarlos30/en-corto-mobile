// Feed: lo que va cayendo, en una sola lista. Pagos confirmados («¡Ya cayó!»),
// cobros mandados / vencidos / rechazados, recordatorios, pedidos de pacientes
// y los avisos de WhatsApp de esta sesión. Ver lib/feed.ts.
import { useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { FlatList, RefreshControl, StyleSheet, View } from "react-native";
import { useActivity } from "../../hooks/useActivity";
import { useNow } from "../../hooks/useApi";
import {
  buildFeed,
  FEED_FILTERS,
  type FeedFilter,
  filterFeed,
} from "../../lib/feed";
import { addDays } from "../../lib/finance";
import { mxDay } from "../../lib/format";
import { alerts, useAlerts } from "../../state/alerts";
import { colors, themed } from "../../theme/tokens";
import { FeedRow } from "../../ui/FeedRow";
import { Empty, ErrorBox, Loading, Segmented, Title, ui } from "../../ui/kit";
import { Text } from "../../ui/Text";

export default function Feed() {
  const now = useNow(60_000);
  const from = addDays(mxDay(new Date(now)), -30);
  const data = useActivity({ from });
  const sessionAlerts = useAlerts();
  const [filter, setFilter] = useState<FeedFilter>("todo");

  // Al salir del Feed, los avisos que se vieron dejan de contar como nuevos.
  useFocusEffect(useCallback(() => () => alerts.markSeen(), []));

  const all = useMemo(
    () =>
      data.data
        ? buildFeed({
            payments: data.data.payments,
            charges: data.data.charges,
            plans: data.data.plans,
            alerts: sessionAlerts,
            now,
          })
        : [],
    [data.data, sessionAlerts, now],
  );
  const items = filterFeed(all, filter);

  const header = (
    <View style={ui.gapM}>
      <Title sub="Lo que va cayendo: pagos, cobros y lo que hacen tus pacientes.">
        Feed
      </Title>
      <Segmented
        label="Mostrar"
        value={filter}
        onChange={setFilter}
        options={FEED_FILTERS}
      />
      <View style={{ height: 4 }} />
    </View>
  );

  return (
    <View style={ui.page}>
      <FlatList
        data={items}
        keyExtractor={(i) => i.id}
        renderItem={({ item }) => <FeedRow item={item} now={new Date(now)} />}
        ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
        ListHeaderComponent={header}
        ListEmptyComponent={
          data.loading ? (
            <Loading />
          ) : data.error ? (
            <ErrorBox message={data.error} onRetry={() => data.reload()} />
          ) : (
            <Empty
              title={
                filter === "todo" ? "Todavía no cae nada." : "Nada por aquí."
              }
              text="Cuando el banco confirme un pago, mandes un cobro o un paciente te escriba, aparece aquí."
            />
          )
        }
        ListFooterComponent={
          data.data ? (
            <Text style={s.foot}>
              Últimos 30 días
              {data.data.complete ? "" : " (lo más reciente)"}. Los avisos de
              WhatsApp de tus pacientes se ven desde que abriste la app: no se
              guardan en el servidor.
            </Text>
          ) : undefined
        }
        contentContainerStyle={ui.pad}
        refreshControl={
          <RefreshControl
            refreshing={data.refreshing}
            onRefresh={() => data.reload()}
            tintColor={colors.accentText}
          />
        }
      />
    </View>
  );
}

const s = themed(() =>
  StyleSheet.create({
    foot: {
      color: colors.ink3,
      fontSize: 13,
      lineHeight: 18,
      marginTop: 20,
      textAlign: "center",
    },
  }),
);
