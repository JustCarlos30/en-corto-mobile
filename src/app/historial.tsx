// «Actividad del equipo»: se abre tocando al agente arriba del chat o desde el
// menú. Arriba, lo que está corriendo o esperando ahora (lib/activity.ts: la
// respuesta en curso, lo por aprobar, los cobros que esperan al banco y los
// recordatorios programados). Abajo, cada plan con sus pasos (cada paso con el
// agente que lo propuso y cómo quedó) y cada pago que confirmó El Banco, lo más
// reciente primero. Sale de /plans, /charges y /payments: el backend no tiene
// un historial de tareas aparte (lib/team.ts).
import { router, useIsFocused } from "expo-router";
import { useMemo, useState } from "react";
import {
  FlatList,
  Pressable,
  RefreshControl,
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
import { AgentAvatar } from "../ui/AgentAvatar";
import { Empty, ErrorBox, Loading, Title, ui } from "../ui/kit";
import { LiveAgent } from "../ui/LiveAgent";
import { ProcessRow } from "../ui/Process";
import { Text } from "../ui/Text";

const LIVE_TONE: Record<LiveState, "ok" | "wait" | "bad" | "off"> = {
  "en-curso": "wait",
  "esperando-tu-si": "wait",
  "esperando-al-banco": "wait",
  programado: "off",
  hecho: "ok",
  "no-se-pudo": "bad",
};

function LiveRow({ item, paused }: { item: LiveItem; paused: boolean }) {
  const open = () => {
    if (item.chargeId) router.push(`/cobro/${item.chargeId}`);
    else if (item.planId)
      router.push({ pathname: "/planes", params: { plan: item.planId } });
    else router.navigate("/chat");
  };
  const name = agentById(item.agent).name;
  return (
    <Pressable
      onPress={open}
      accessibilityRole="button"
      accessibilityLabel={`${name}: ${item.text}. ${LIVE_LABEL[item.state]}`}
      style={({ pressed }) => [s.live, pressed && s.livePressed]}
    >
      <LiveAgent
        id={item.agent}
        size={34}
        motion={item.state === "en-curso" ? "working" : "idle"}
        paused={paused}
      />
      <View style={ui.grow}>
        <Text style={s.agent}>{name}</Text>
        <Text style={s.taskText}>{item.text}</Text>
        <Text
          style={[s.liveNote, LIVE_TONE[item.state] === "bad" && s.liveBad]}
        >
          {LIVE_LABEL[item.state]}
        </Text>
      </View>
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
        <Text style={s.entryTitle}>{e.title}</Text>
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
  const focused = useIsFocused();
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

  const header = (
    <View>
      <Title sub="Lo que tu equipo está haciendo ahora y todo lo que ha hecho.">
        Actividad del equipo
      </Title>
      <Text style={s.h2} accessibilityRole="header">
        Ahora mismo
      </Text>
      {data.data ? (
        live.length > 0 ? (
          <View style={s.liveList}>
            {live.map((it) => (
              <LiveRow key={it.key} item={it} paused={!focused} />
            ))}
          </View>
        ) : (
          <Text style={s.calm}>
            Nada corriendo ni esperando. Cuando le pidas algo, aquí lo ves.
          </Text>
        )
      ) : null}
      <Text style={[s.h2, s.h2Gap]} accessibilityRole="header">
        Lo que ha hecho
      </Text>
      <View style={s.team} accessibilityRole="tablist">
        {TEAM_ORDER.map((id) => {
          const on = agent === id;
          const name = agentById(id).name;
          const n = counts[id] ?? 0;
          return (
            <Pressable
              key={id}
              onPress={() => setAgent(on ? null : id)}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${name}: ${n} hechas. ${on ? "Quitar filtro" : "Ver solo lo suyo"}`}
              style={[s.member, on && s.memberOn]}
            >
              <AgentAvatar id={id} size={22} background={colors.bg} />
              <Text style={[s.memberName, on && s.memberNameOn]}>{name}</Text>
              <Text style={s.memberCount}>{n}</Text>
            </Pressable>
          );
        })}
      </View>
      {agent ? (
        <Text style={s.filtering}>
          Solo lo de {agentById(agent).name}. Tócalo otra vez para ver todo.
        </Text>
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
              title="Tu equipo todavía no ha hecho nada."
              text="Escríbele en el chat: lo que proponga y apruebes queda aquí."
            />
          )
        }
        ListFooterComponent={
          data.data ? (
            <Text style={s.foot}>
              Sale de los planes (lo que tu equipo propuso y tú decidiste) y de
              los pagos confirmados de los últimos 90 días. La hora es la del
              plan: el servidor no guarda la hora de cada paso.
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
      fontSize: 18,
      fontWeight: "700",
      marginBottom: 10,
    },
    h2Gap: { marginTop: 24 },
    liveList: {
      borderRadius: radius.surface,
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: colors.surface,
      overflow: "hidden",
    },
    live: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 12,
      minHeight: 64,
      paddingVertical: 10,
      paddingHorizontal: 12,
      borderBottomWidth: 1,
      borderBottomColor: colors.line,
    },
    liveNote: { color: colors.accentText, fontSize: 13, marginTop: 2 },
    liveBad: { color: colors.danger },
    livePressed: { backgroundColor: colors.surface2 },
    calm: { color: colors.ink3, fontSize: 14, lineHeight: 20 },
    // Filtro por agente: pastillas del mismo alto, cara chica, nombre y cuenta.
    team: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 8 },
    member: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      minHeight: 40,
      paddingHorizontal: 12,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: colors.line,
    },
    memberOn: { borderColor: colors.ink2, backgroundColor: colors.surface },
    memberName: { color: colors.ink2, fontSize: 14 },
    memberNameOn: { color: colors.ink },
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
