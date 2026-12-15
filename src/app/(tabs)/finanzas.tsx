// Finanzas: cuánto ha caído. Lo confirmado sale de /payments (solo pagos que el
// banco confirmó); lo cobrado y lo que falta, de /charges. Ver lib/finance.ts.
import { router } from "expo-router";
import { useMemo, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useActivity } from "../../hooks/useActivity";
import { useNow } from "../../hooks/useApi";
import {
  dailyConfirmed,
  inPeriod,
  PERIODS,
  type Period,
  periodStart,
  progressText,
  summarize,
} from "../../lib/finance";
import { formatDateTime, formatMoney, mxDay } from "../../lib/format";
import { colors, radius, themed } from "../../theme/tokens";
import { BarChart } from "../../ui/BarChart";
import {
  Button,
  Card,
  Chip,
  Empty,
  ErrorBox,
  Loading,
  Section,
  Segmented,
  Title,
  ui,
} from "../../ui/kit";
import { Text } from "../../ui/Text";

function Split({
  label,
  count,
  minor,
  total,
  tone,
}: {
  label: string;
  count: number;
  minor: number;
  total: number;
  tone: "ok" | "wait" | "bad";
}) {
  const pct = total ? Math.round((count / total) * 100) : 0;
  return (
    <View
      style={s.split}
      accessible
      accessibilityLabel={`${label}: ${count}, ${formatMoney(minor)}`}
    >
      <View style={s.splitHead}>
        <Text style={s.splitLabel}>{label}</Text>
        <Text style={s.splitValue}>
          {count} · {formatMoney(minor)}
        </Text>
      </View>
      <View style={s.meter}>
        <View
          style={[
            s.meterFill,
            { width: `${pct}%` },
            tone === "wait" && s.fillWait,
            tone === "bad" && s.fillBad,
          ]}
        />
      </View>
    </View>
  );
}

export default function Finanzas() {
  const now = useNow(60_000);
  const today = mxDay(new Date(now));
  // Lo más viejo que pide cualquiera de los periodos.
  const month = periodStart("mes", today);
  const week = periodStart("semana", today);
  const from = [month, week].sort()[0] as string;
  const data = useActivity({ from, plans: false });
  const [period, setPeriod] = useState<Period>("mes");
  const info = PERIODS.find((p) => p.value === period) ?? { long: "este mes" };

  const payments = data.data?.payments ?? [];
  const charges = data.data?.charges ?? [];
  const sum = useMemo(
    () => summarize(payments, charges, period, today),
    [payments, charges, period, today],
  );
  const bars = useMemo(
    () => dailyConfirmed(payments, today),
    [payments, today],
  );
  const list = payments.filter((p) =>
    inPeriod(mxDay(new Date(p.verifiedAt)), period, today),
  );
  const nothing = sum.charges === 0 && sum.confirmedCount === 0;

  return (
    <ScrollView
      style={ui.page}
      contentContainerStyle={ui.pad}
      refreshControl={
        <RefreshControl
          refreshing={data.refreshing}
          onRefresh={() => data.reload()}
          tintColor={colors.accentText}
        />
      }
    >
      <Title sub="Solo cuenta lo que el banco confirmó.">Finanzas</Title>
      <Segmented
        label="Periodo"
        value={period}
        onChange={setPeriod}
        options={PERIODS}
      />

      {data.loading ? (
        <Loading />
      ) : data.error && !data.data ? (
        <View style={s.gapTop}>
          <ErrorBox message={data.error} onRetry={() => data.reload()} />
        </View>
      ) : nothing ? (
        <View style={s.gapTop}>
          <Empty
            title="Sin cobros todavía"
            text={`No hay cobros ni pagos ${info.long}. Pídele a tu equipo en el chat que cobre tus citas y aquí verás lo que vaya cayendo.`}
          >
            <Button label="Ir al chat" onPress={() => router.push("/chat")} />
          </Empty>
        </View>
      ) : (
        <>
          <Card style={s.hero}>
            <Text style={s.heroLabel}>Confirmado {info.long}</Text>
            <Text
              style={s.heroValue}
              accessibilityLabel={`${formatMoney(sum.confirmedMinor)} confirmados ${info.long}`}
            >
              {formatMoney(sum.confirmedMinor)}
            </Text>
            <Text style={s.heroNote}>
              {sum.confirmedCount} {sum.confirmedCount === 1 ? "pago" : "pagos"}{" "}
              con «¡Ya cayó!» · {progressText(sum)}
            </Text>
          </Card>

          {sum.charges > 0 ? (
            <Section title={`Cobros de citas ${info.long}`}>
              <Card style={ui.gapM}>
                <Split
                  label="Pagados"
                  count={sum.paidCount}
                  minor={sum.paidMinor}
                  total={sum.charges}
                  tone="ok"
                />
                <Split
                  label="Por caer"
                  count={sum.waitingCount}
                  minor={sum.waitingMinor}
                  total={sum.charges}
                  tone="wait"
                />
                {sum.lostCount ? (
                  <Split
                    label="Vencidos o rechazados"
                    count={sum.lostCount}
                    minor={sum.lostMinor}
                    total={sum.charges}
                    tone="bad"
                  />
                ) : null}
                <Text style={ui.ink3}>
                  Por la fecha de la cita. «Por caer»: mandado, esperando al
                  banco.
                </Text>
              </Card>
            </Section>
          ) : null}

          <Section title="Confirmado por día · últimos 7 días">
            <Card>
              <BarChart bars={bars} today={today} />
            </Card>
          </Section>

          <Section
            title={`Pagos ${info.long}`}
            right={
              <Button
                label="Todos los cobros"
                kind="ghost"
                compact
                onPress={() => router.push("/cobros")}
              />
            }
          >
            {list.length === 0 ? (
              <Text style={ui.ink2}>
                Todavía no cae ningún pago {info.long}.
              </Text>
            ) : (
              list.map((p) => (
                <Card
                  key={p.chargeId}
                  onPress={() => router.push(`/cobro/${p.chargeId}`)}
                  label={`${p.alias}, ${formatMoney(p.amountMinor)}, ${formatDateTime(p.verifiedAt)}`}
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
              ))
            )}
            {data.data && !data.data.complete ? (
              <Text style={ui.ink3}>Muestro lo más reciente que cargó.</Text>
            ) : null}
          </Section>
        </>
      )}
    </ScrollView>
  );
}

const s = themed(() =>
  StyleSheet.create({
    gapTop: { marginTop: 16 },
    hero: { marginTop: 16, gap: 4, padding: 20 },
    heroLabel: { color: colors.ink2, fontSize: 14, fontWeight: "600" },
    heroValue: {
      color: colors.accentText,
      fontSize: 40,
      fontWeight: "800",
      letterSpacing: -1,
      fontVariant: ["tabular-nums"],
    },
    heroNote: { color: colors.ink2, fontSize: 14 },
    split: { gap: 6 },
    splitHead: {
      flexDirection: "row",
      justifyContent: "space-between",
      gap: 8,
    },
    splitLabel: { color: colors.ink, fontSize: 15, fontWeight: "600" },
    splitValue: {
      color: colors.ink2,
      fontSize: 14,
      fontVariant: ["tabular-nums"],
    },
    meter: {
      height: 8,
      borderRadius: radius.pill,
      backgroundColor: colors.surface2,
      overflow: "hidden",
    },
    meterFill: {
      height: 8,
      borderRadius: radius.pill,
      backgroundColor: colors.accentText,
    },
    fillWait: { backgroundColor: colors.ink3 },
    fillBad: { backgroundColor: colors.danger },
    right: { alignItems: "flex-end", gap: 6 },
    amount: {
      color: colors.ink,
      fontSize: 16,
      fontWeight: "600",
      fontVariant: ["tabular-nums"],
    },
  }),
);
