import { router } from "expo-router";
import { useState } from "react";
import { FlatList, RefreshControl, StyleSheet, View } from "react-native";
import { api } from "../api/client";
import { call } from "../api/errors";
import type { Charge, Payment } from "../api/types";
import { usePaged } from "../hooks/useApi";
import { formatDateTime, formatMoney, mxDay } from "../lib/format";
import { useAppEvents } from "../state/events";
import { colors, themed } from "../theme/tokens";
import {
  Card,
  Chip,
  Empty,
  ErrorBox,
  Loading,
  Segmented,
  Title,
  ui,
} from "../ui/kit";
import { ChargeRow } from "../ui/rows";
import { Text } from "../ui/Text";

type Range = "hoy" | "7" | "30" | "todo";
const RANGES: { value: Range; label: string }[] = [
  { value: "hoy", label: "Hoy" },
  { value: "7", label: "7 días" },
  { value: "30", label: "30 días" },
  { value: "todo", label: "Todo" },
];

function rangeQuery(r: Range): { from?: string; to?: string } {
  const today = mxDay();
  if (r === "todo") return {};
  if (r === "hoy") return { from: today, to: today };
  return { from: mxDay(new Date(), -(Number(r) - 1)), to: today };
}

function PaymentRow({ p }: { p: Payment }) {
  return (
    <Card
      onPress={() => router.push(`/cobro/${p.chargeId}`)}
      label={`${p.alias}, ${formatMoney(p.amountMinor)}, confirmado por el banco ${formatDateTime(p.verifiedAt)}`}
    >
      <View style={ui.row}>
        <View style={ui.grow}>
          <Text style={ui.strong}>{p.alias}</Text>
          <Text style={ui.ink3}>
            {p.concept ? `${p.concept} · ` : ""}
            {formatDateTime(p.verifiedAt)}
          </Text>
        </View>
        <View style={s.right}>
          <Text style={s.amount}>{formatMoney(p.amountMinor)}</Text>
          <Chip label="¡Ya cayó!" tone="ok" />
        </View>
      </View>
    </Card>
  );
}

export default function Cobros() {
  const [tab, setTab] = useState<"cobros" | "pagos">("cobros");
  const [range, setRange] = useState<Range>("7");
  const q = rangeQuery(range);

  const charges = usePaged<Charge>(
    (cursor) =>
      call(
        api.GET("/charges", { params: { query: { ...q, cursor, limit: 30 } } }),
      ),
    [range],
  );
  const payments = usePaged<Payment>(
    (cursor) =>
      call(
        api.GET("/payments", {
          params: { query: { ...q, cursor, limit: 30 } },
        }),
      ),
    [range],
  );

  useAppEvents(["charge.updated", "payment.verified"], () => {
    void charges.reload({ silent: true });
    void payments.reload({ silent: true });
  });

  const list = tab === "cobros" ? charges : payments;
  const total = payments.items.reduce((sum, p) => sum + p.amountMinor, 0);

  const header = (
    <View style={ui.gapM}>
      <Title>Cobros y pagos</Title>
      <Segmented
        label="Ver"
        value={tab}
        onChange={setTab}
        options={[
          { value: "cobros", label: "Cobros" },
          { value: "pagos", label: "Pagos" },
        ]}
      />
      <Segmented
        label="Periodo"
        value={range}
        onChange={setRange}
        options={RANGES}
      />
      {tab === "pagos" && payments.data ? (
        <Text style={s.total}>
          {formatMoney(total)} confirmados por el banco
          {payments.data.nextCursor ? " (en lo cargado)" : ""}
        </Text>
      ) : null}
      <View style={{ height: 4 }} />
    </View>
  );

  return (
    <View style={ui.page}>
      <FlatList<Charge | Payment>
        data={list.items}
        keyExtractor={(item) =>
          "id" in item ? item.id : `pay-${item.chargeId}`
        }
        renderItem={({ item }) =>
          "id" in item ? (
            <ChargeRow charge={item} showDay />
          ) : (
            <PaymentRow p={item} />
          )
        }
        ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
        ListHeaderComponent={header}
        ListEmptyComponent={
          list.loading ? (
            <Loading />
          ) : list.error ? (
            <ErrorBox message={list.error} onRetry={() => list.reload()} />
          ) : tab === "cobros" ? (
            <Empty title="No hay cobros en este periodo." />
          ) : (
            <Empty
              title="No hay pagos confirmados en este periodo."
              text="Aquí solo aparecen los pagos que el banco ya confirmó."
            />
          )
        }
        ListFooterComponent={
          list.loadingMore ? <Loading label="Cargando más…" /> : undefined
        }
        onEndReached={() => list.loadMore()}
        onEndReachedThreshold={0.4}
        contentContainerStyle={ui.pad}
        refreshControl={
          <RefreshControl
            refreshing={list.refreshing}
            onRefresh={() => list.reload()}
            tintColor={colors.accentText}
          />
        }
      />
    </View>
  );
}

const s = themed(() =>
  StyleSheet.create({
    right: { alignItems: "flex-end", gap: 6 },
    amount: {
      color: colors.ink,
      fontSize: 16,
      fontWeight: "600",
      fontVariant: ["tabular-nums"],
    },
    total: { color: colors.accentText, fontSize: 18, fontWeight: "700" },
  }),
);
