// «Actividad del equipo»: se abre tocando al agente arriba del chat o desde el
// menú. Arriba, lo que está corriendo o esperando ahora (lib/activity.ts: la
// respuesta en curso, lo por aprobar, los cobros que esperan al banco y los
// recordatorios programados). Abajo, cada plan con sus pasos (cada paso con el
// agente que lo propuso y cómo quedó) y cada pago que confirmó El Banco, lo más
// reciente primero. Sale de /plans, /charges y /payments: el backend no tiene
// un historial de tareas aparte (lib/team.ts).
import { router } from "expo-router";
import { useMemo, useState } from "react";
import {
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { useActivity } from "../hooks/useActivity";
import { useNow } from "../hooks/useApi";
import {
  LIVE_LABEL,
  type LiveItem,
  type LiveState,
  runningNow,
} from "../lib/activity";
import { type AgentId, agentById } from "../lib/agents";
import { addDays } from "../lib/finance";
import { formatDateTime, mxDay, relativeAgo } from "../lib/format";
import type { StepTone } from "../lib/process";
import {
  doneByAgent,
  type HistoryEntry,
  type HistoryStatus,
  TEAM_ORDER,
  teamHistory,
} from "../lib/team";
import { useTeamLive } from "../state/team-live";
import { colors, radius, themed } from "../theme/tokens";
import { AgentBadge } from "../ui/AgentBadge";
import { Icon } from "../ui/Icon";
import { Empty, ErrorBox, Loading, Title, ui } from "../ui/kit";
import { ProcessRow } from "../ui/Process";
import { Text } from "../ui/Text";

/** Lo que te toca a ti va en lima; lo demás, tenue. */
const NEEDS_YOU: readonly LiveState[] = ["esperando-tu-si"];

function LiveRow({ item }: { item: LiveItem }) {
  const open = () => {
    if (item.chargeId) router.push(`/cobro/${item.chargeId}`);
    else if (item.planId)
      router.push({ pathname: "/planes", params: { plan: item.planId } });
    else router.navigate("/chat");
  };
  const name = agentById(item.agent).name;
  const state = LIVE_LABEL[item.state];
  const mine = NEEDS_YOU.includes(item.state);
  return (
    <Pressable
      onPress={open}
      accessibilityRole="button"
      accessibilityLabel={`${item.text}. ${name}. ${state}`}
      style={({ pressed }) => [s.live, pressed && s.livePressed]}
    >
      <AgentBadge id={item.agent} />
      <View style={ui.grow}>
        <Text style={s.taskText}>{item.text}</Text>
        <Text style={s.liveMeta}>
          {name} ·{" "}
          <Text
            style={
              item.state === "no-se-pudo"
                ? s.liveBad
                : mine
                  ? s.liveMine
                  : undefined
            }
          >
            {state}
          </Text>
        </Text>
      </View>
      <Icon name="chevron" size={16} color={colors.ink3} style={s.chev} />
    </Pressable>
  );
}

const MARK: Record<HistoryStatus, StepTone> = {
  done: "ok",
  pending: "wait",
  rejected: "off",
  failed: "bad",
  off: "off",
};

/** «Hecho» ya lo dice la marca; lo demás («Mandado, esperando al banco») sí se escribe. */
function taskNote(t: HistoryEntry["tasks"][number]): string | null {
  if (t.result && t.result !== t.text) return t.result;
  return t.label === "Hecho" || t.label === "Confirmado" ? null : t.label;
}

function Entry({ e, now }: { e: HistoryEntry; now: Date }) {
  const open = () => {
    if (e.kind === "payment" && e.chargeId) router.push(`/cobro/${e.chargeId}`);
    else if (e.planId)
      router.push({ pathname: "/planes", params: { plan: e.planId } });
  };
  return (
    <Pressable
      onPress={open}
      accessibilityRole="button"
      accessibilityLabel={`${e.title}, ${formatDateTime(e.at)}`}
      style={({ pressed }) => [s.entry, pressed && s.entryPressed]}
    >
      <View style={s.entryHead}>
        <Text style={s.entryTitle}>
          {e.title.split(" · ")[0]}
          {e.title.includes(" · ") ? (
            <Text style={s.entryFrom}>
              {" · "}
              {e.title.split(" · ").slice(1).join(" · ")}
            </Text>
          ) : null}
        </Text>
        <Text style={s.when}>{relativeAgo(e.at, now)}</Text>
      </View>
      {e.tasks.map((t, i) => {
        const waiting = /^(Mandado|Programado)/.test(t.label);
        const tone: StepTone = waiting ? "live" : MARK[t.status];
        return (
          <ProcessRow
            key={t.key}
            agent={t.agent}
            text={t.text}
            note={taskNote(t)}
            tone={tone}
            last={i === e.tasks.length - 1}
          />
        );
      })}
    </Pressable>
  );
}

export default function Historial() {
  const now = useNow(60_000);
  const from = addDays(mxDay(new Date(now)), -90);
  const data = useActivity({ from });
  const [agent, setAgent] = useState<AgentId | null>(null);
  const { answering } = useTeamLive();
  const live = useMemo(
    () =>
      runningNow({
        answering,
        plans: data.data?.plans ?? [],
        charges: data.data?.charges ?? [],
      }),
    [answering, data.data],
  );

  const history = useMemo(
    () => (data.data ? teamHistory(data.data.plans, data.data.payments) : []),
    [data.data],
  );
  const counts = useMemo(() => doneByAgent(history), [history]);
  const shown = agent
    ? history
        .map((e) => ({ ...e, tasks: e.tasks.filter((t) => t.agent === agent) }))
        .filter((e) => e.tasks.length > 0)
    : history;

  const withWork = TEAM_ORDER.filter((id) => (counts[id] ?? 0) > 0);
  const header = (
    <View>
      <Title sub="Lo que tu equipo hace ahora y lo que ya hizo.">
        Actividad
      </Title>
      <Text style={s.h2} accessibilityRole="header">
        Ahora
      </Text>
      {data.data ? (
        live.length > 0 ? (
          <View>
            {live.map((it) => (
              <LiveRow key={it.key} item={it} />
            ))}
          </View>
        ) : (
          <Text style={s.calm}>Nada en curso ni esperando tu sí.</Text>
        )
      ) : null}
      <Text style={[s.h2, s.h2Gap]} accessibilityRole="header">
        Ya hecho
      </Text>
      {withWork.length > 1 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={s.team}
          accessibilityRole="tablist"
        >
          <Pressable
            onPress={() => setAgent(null)}
            accessibilityRole="tab"
            accessibilityState={{ selected: agent === null }}
            accessibilityLabel="Todo el equipo"
            style={[s.member, agent === null && s.memberOn]}
          >
            <Text style={[s.memberName, agent === null && s.memberNameOn]}>
              Todos
            </Text>
          </Pressable>
          {withWork.map((id) => {
            const on = agent === id;
            const name = agentById(id).name;
            const n = counts[id] ?? 0;
            return (
              <Pressable
                key={id}
                onPress={() => setAgent(on ? null : id)}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`${name}: ${n} hechas`}
                style={[s.member, on && s.memberOn]}
              >
                <Text style={[s.memberName, on && s.memberNameOn]}>{name}</Text>
                <Text style={s.memberCount}>{n}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}
    </View>
  );

  return (
    <View style={ui.page}>
      <FlatList
        data={shown}
        keyExtractor={(e) => e.key}
        renderItem={({ item }) => <Entry e={item} now={new Date(now)} />}
        ListHeaderComponent={header}
        ListEmptyComponent={
          data.loading ? (
            <Loading />
          ) : data.error ? (
            <ErrorBox message={data.error} onRetry={() => data.reload()} />
          ) : (
            <Empty
              title="Todavía no hay nada hecho."
              text="Lo que apruebes en el chat queda aquí."
            />
          )
        }
        ListFooterComponent={
          data.data ? (
            <Text style={s.foot}>
              Últimos 90 días. La hora es la de la propuesta completa.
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
    h2: {
      color: colors.ink,
      fontSize: 17,
      fontWeight: "700",
      marginBottom: 4,
    },
    h2Gap: { marginTop: 24 },
    live: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 12,
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: colors.line,
    },
    liveMeta: {
      color: colors.ink3,
      fontSize: 13,
      lineHeight: 18,
      marginTop: 2,
    },
    liveMine: { color: colors.accentText, fontWeight: "600" },
    liveBad: { color: colors.danger },
    livePressed: { backgroundColor: colors.surface },
    chev: { marginTop: 4 },
    calm: { color: colors.ink3, fontSize: 14, lineHeight: 20 },
    // Filtro por agente: pastillas del mismo alto, cara chica, nombre y cuenta.
    team: { gap: 8, paddingBottom: 4 },
    member: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      minHeight: 36,
      paddingHorizontal: 14,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: colors.line,
    },
    memberOn: { borderColor: colors.ink, backgroundColor: colors.surface },
    memberName: { color: colors.ink2, fontSize: 14 },
    memberNameOn: { color: colors.ink, fontWeight: "600" },
    memberCount: {
      color: colors.ink3,
      fontSize: 13,
      fontVariant: ["tabular-nums"],
    },
    filtering: { color: colors.ink2, fontSize: 13, marginBottom: 12 },
    // Cada plan es un bloque sobre el fondo, separado por una línea.
    entry: {
      paddingVertical: 16,
      borderTopWidth: 1,
      borderTopColor: colors.line,
    },
    entryPressed: { backgroundColor: colors.surface },
    entryHead: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "baseline",
      gap: 8,
      marginBottom: 12,
    },
    entryFrom: { color: colors.ink3, fontWeight: "400" },
    entryTitle: {
      color: colors.ink2,
      fontSize: 13,
      fontWeight: "600",
      flex: 1,
    },
    when: { color: colors.ink3, fontSize: 12 },
    agent: { color: colors.ink3, fontSize: 12, fontWeight: "600" },
    taskText: { color: colors.ink, fontSize: 15, lineHeight: 21 },
    foot: {
      color: colors.ink3,
      fontSize: 13,
      lineHeight: 18,
      marginTop: 20,
      textAlign: "center",
    },
  }),
);
