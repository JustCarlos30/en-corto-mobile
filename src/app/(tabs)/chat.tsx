// Chat con tu equipo: la casa de la app. La respuesta no llega en la respuesta
// HTTP: llega como evento `chat.message` y se recarga el historial; si el
// evento no llega, mientras espera se vuelve a pedir cada 4 s (lib/reply-poll.ts).
//
// - Lo que ella manda se pinta al instante (con su clientId) y se cambia por
//   el del servidor cuando llega; el orden sale de lib/chat-order.ts.
// - Mientras el equipo contesta se ven tres puntos con el agente que trabaja.
// - Si un mensaje no llegó o el equipo no pudo con él, se dice claro y se
//   puede reintentar (con otro clientId: el servidor lo trata como nuevo).
// - Reacciones: las de ella se guardan solo en este teléfono; las del equipo
//   se derivan de lo que pasó con su mensaje (lib/reactions.ts).
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  Easing,
  FlatList,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { api } from "../../api/client";
import { call, errorMessage } from "../../api/errors";
import type { Plan } from "../../api/types";
import { useAccountSignals } from "../../hooks/useAccountSignals";
import { useApi } from "../../hooks/useApi";
import { activeAgents } from "../../lib/active-agent";
import { agentById } from "../../lib/agents";
import { chatEvent, chatSpeaker } from "../../lib/chat-blocks";
import {
  awaitingReply,
  isLocal,
  localId,
  mergeMessages,
  type ShownMessage,
} from "../../lib/chat-order";
import {
  type ChatShortcut,
  chatShortcuts,
  type ShortcutId,
} from "../../lib/chat-shortcuts";
import {
  cardMode,
  type FirstStep,
  type FirstStepId,
  firstSteps,
  sawIncomplete,
  shouldCelebrate,
  showInMenu,
} from "../../lib/first-steps";
import { formatDateTime } from "../../lib/format";
import { messageText, planTouchedByCharge } from "../../lib/plans";
import {
  REACTION_ICON,
  REACTIONS,
  type Reaction,
  type TeamReaction,
  teamReaction,
} from "../../lib/reactions";
import { startReplyPoll } from "../../lib/reply-poll";
import { useVocab } from "../../state/business";
import { chatFocus } from "../../state/chat-focus";
import { useAppEvents } from "../../state/events";
import {
  loadFirstStepsPrefs,
  setFirstStepsPending,
  updateFirstStepsPrefs,
  useFirstStepsPrefs,
} from "../../state/first-steps";
import { loadReactions, react, useReactions } from "../../state/reactions";
import { setAnswering, teamLive } from "../../state/team-live";
import { colors, radius, themed } from "../../theme/tokens";
import { AgentTag } from "../../ui/AgentAvatar";
import { AgentBadge } from "../../ui/AgentBadge";
import { ChargeNotice } from "../../ui/ChargeBlockedNotice";
import { Dictate } from "../../ui/Dictate";
import { FirstStepsCard } from "../../ui/FirstStepsCard";
import { Icon } from "../../ui/Icon";
import { KeyboardScreen } from "../../ui/KeyboardScreen";
import { Button, ErrorBox, Loading, ui } from "../../ui/kit";
import { LiveAgent } from "../../ui/LiveAgent";
import { MessageBlocks } from "../../ui/MessageBlocks";
import { NATIVE_DRIVER, useReducedMotion } from "../../ui/motion";
import { InlinePlan } from "../../ui/PlanCard";
import { TeamHeader } from "../../ui/TeamHeader";
import { Text } from "../../ui/Text";
import { TypingBubble } from "../../ui/TypingBubble";

const newClientId = () =>
  `app-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/** La sugerencia de abajo que hace lo mismo que cada paso (para no repetirla). */
const STEP_SHORTCUT: Partial<Record<FirstStepId, ShortcutId>> = {
  cliente: "primer-cliente",
  cita: "primera-cita",
  calendario: "conectar",
};

/** Sin respuesta en este tiempo, los puntos se quitan (y se dice). */
const REPLY_PATIENCE_MS = 90_000;

/** Un saltito al aparecer (la reacción del equipo). */
function Pop({ play, children }: { play: boolean; children: React.ReactNode }) {
  const reduce = useReducedMotion();
  const v = useRef(new Animated.Value(play && !reduce ? 0 : 1)).current;
  useEffect(() => {
    if (!play || reduce) return;
    Animated.timing(v, {
      toValue: 1,
      duration: 520,
      easing: Easing.out(Easing.back(3)),
      useNativeDriver: NATIVE_DRIVER,
    }).start();
  }, [play, reduce, v]);
  return (
    <Animated.View
      style={{
        opacity: v.interpolate({
          inputRange: [0, 0.3, 1],
          outputRange: [0, 1, 1],
        }),
        transform: [
          {
            scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }),
          },
        ],
      }}
    >
      {children}
    </Animated.View>
  );
}

function Bubble({
  m,
  mine: reactionMine,
  team,
  fresh,
  retried,
  picking,
  onPick,
  onLongPress,
  onRetry,
}: {
  m: ShownMessage;
  mine?: Reaction;
  team: TeamReaction | null;
  fresh: boolean;
  retried: boolean;
  picking: boolean;
  onPick: (r: Reaction) => void;
  onLongPress: () => void;
  onRetry: () => void;
}) {
  const own = m.role === "operadora";
  const speaker = chatSpeaker(m);
  const event = chatEvent(m);
  const sendFailed = !!m.sendFailed;
  const failed = sendFailed || m.status === "failed";
  const state =
    m.status === "queued" || (isLocal(m) && !sendFailed)
      ? "Enviando…"
      : failed
        ? null
        : null;
  const meta = [formatDateTime(m.at), state].filter(Boolean).join(" · ");
  const failLine = sendFailed
    ? "No le llegó a tu equipo. Revisa tu conexión."
    : "Tu equipo no pudo con este mensaje.";
  const reactionLabel = [
    reactionMine ? `Tu reacción: ${reactionMine}` : null,
    team ? `${agentById(team.agent).name}: ${team.label}` : null,
  ]
    .filter(Boolean)
    .join(". ");
  return (
    <View style={s.item}>
      <Pressable
        onLongPress={onLongPress}
        delayLongPress={350}
        style={[
          s.bubble,
          own ? s.out : s.in,
          event && s.event,
          failed && s.outFailed,
        ]}
        accessible
        accessibilityRole="text"
        accessibilityLabel={`${own ? "Tú" : speaker ? agentById(speaker).name : "Tu equipo"}: ${event ? event.text : m.text}. ${meta}${failed ? `. ${failLine}` : ""}${reactionLabel ? `. ${reactionLabel}` : ""}`}
        accessibilityHint="Mantén presionado para reaccionar"
        accessibilityActions={[{ name: "longpress", label: "Reaccionar" }]}
        onAccessibilityAction={onLongPress}
      >
        {event ? (
          // Un hecho del equipo (cita agendada, sin confirmar, pago): bloque
          // con quién lo firma y la hora en la misma línea.
          <>
            <View style={s.eventHead}>
              <AgentBadge id={event.agent} size={24} />
              <Text style={s.eventWho}>{agentById(event.agent).name}</Text>
              <Text style={s.eventAt}>{meta}</Text>
            </View>
            <Text style={s.eventText}>{event.text}</Text>
          </>
        ) : (
          <>
            {speaker ? (
              <AgentTag id={speaker} background={colors.surface} />
            ) : null}
            {own ? (
              <Text style={[s.text, s.textOut]}>{m.text}</Text>
            ) : (
              <MessageBlocks
                text={messageText(m.text, !!m.planId)}
                textStyle={s.text}
              />
            )}
            <Text style={[s.meta, own && s.metaOut]}>{meta}</Text>
          </>
        )}
      </Pressable>

      {reactionMine || team ? (
        <View style={[s.reactions, own ? s.reactionsOut : s.reactionsIn]}>
          {team ? (
            <Pop play={fresh}>
              <View style={s.teamReaction}>
                <LiveAgent
                  id={team.agent}
                  size={18}
                  motion="still"
                  hop={fresh ? 1 : 0}
                  background={colors.surface2}
                />
                <Icon
                  name={REACTION_ICON[team.emoji].icon}
                  size={14}
                  color={colors.accentText}
                />
              </View>
            </Pop>
          ) : null}
          {reactionMine ? (
            <Pressable
              onPress={() => onPick(reactionMine)}
              accessibilityRole="button"
              accessibilityLabel={`Quitar tu reacción: ${REACTION_ICON[reactionMine].label}`}
              style={s.myReaction}
            >
              <Icon
                name={REACTION_ICON[reactionMine].icon}
                size={14}
                color={colors.ink}
              />
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {picking ? (
        <View
          style={[s.picker, own ? s.reactionsOut : s.reactionsIn]}
          accessibilityRole="menu"
        >
          {REACTIONS.map((r) => (
            <Pressable
              key={r}
              onPress={() => onPick(r)}
              accessibilityRole="menuitem"
              accessibilityLabel={REACTION_ICON[r].label}
              accessibilityState={{ selected: reactionMine === r }}
              style={({ pressed }) => [
                s.pick,
                reactionMine === r && s.pickOn,
                pressed && s.pickPressed,
              ]}
            >
              <Icon
                name={REACTION_ICON[r].icon}
                size={20}
                color={reactionMine === r ? colors.accentText : colors.ink2}
              />
            </Pressable>
          ))}
        </View>
      ) : null}

      {own && failed ? (
        <View style={s.failRow}>
          <Text
            style={[s.failText, retried && s.failDone]}
            accessibilityLiveRegion="polite"
          >
            {retried ? "Lo volviste a mandar abajo." : failLine}
          </Text>
          {retried ? null : (
            <Pressable
              onPress={onRetry}
              accessibilityRole="button"
              accessibilityLabel="Reintentar: volver a mandar este mensaje"
              style={({ pressed }) => [s.retry, pressed && s.retryPressed]}
            >
              <Icon name="reintentar" size={16} color={colors.ink} />
              <Text style={s.retryText}>Reintentar</Text>
            </Pressable>
          )}
        </View>
      ) : null}

      {m.planId ? (
        <View style={s.plan}>
          <InlinePlan planId={m.planId} />
        </View>
      ) : null}
    </View>
  );
}

function Suggestions({
  items,
  onRun,
  onDismiss,
}: {
  items: ChatShortcut[];
  onRun: (c: ChatShortcut) => void;
  onDismiss: (c: ChatShortcut) => void;
}) {
  if (items.length === 0) return null;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      style={s.suggestBar}
      contentContainerStyle={s.suggest}
    >
      {items.map((c) => (
        <View key={c.id} style={[s.sug, c.primary && s.sugPrimary]}>
          <Pressable
            onPress={() => onRun(c)}
            accessibilityRole="button"
            accessibilityLabel={c.label}
            accessibilityHint={
              c.draft ? "Escribe el mensaje por ti; tú lo mandas" : "Abre"
            }
            style={({ pressed }) => [s.sugMain, pressed && s.sugPressed]}
          >
            <Text
              style={[s.sugText, c.primary && s.sugTextPrimary]}
              numberOfLines={1}
            >
              {c.label}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => onDismiss(c)}
            accessibilityRole="button"
            accessibilityLabel={`Quitar la sugerencia ${c.label}`}
            hitSlop={8}
            style={s.sugX}
          >
            <Icon
              name="cerrar"
              size={14}
              color={c.primary ? colors.accentInk : colors.ink3}
            />
          </Pressable>
        </View>
      ))}
    </ScrollView>
  );
}

export default function Chat() {
  const v = useVocab();
  const [messages, setMessages] = useState<ShownMessage[]>([]);
  const echoes = useRef(new Map<string, string>()).current;
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [sentAt, setSentAt] = useState<number | null>(null);
  const [slow, setSlow] = useState(false);
  const [retried, setRetried] = useState<ReadonlySet<string>>(new Set());
  const [picking, setPicking] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(new Set());
  const [justPaid, setJustPaid] = useState(false);
  const [hop, setHop] = useState(0);
  const reactions = useReactions();

  useEffect(() => {
    loadReactions();
  }, []);

  // Planes recientes: dicen quién trabaja (arriba al centro) y quién reacciona.
  const plans = useApi(
    () => call(api.GET("/plans", { params: { query: { limit: 50 } } })),
    [],
  );
  const reloadPlans = plans.reload;
  useFocusEffect(
    useCallback(() => {
      void reloadPlans({ silent: true });
    }, [reloadPlans]),
  );
  useAppEvents(["plan.created", "plan.updated"], () => {
    void reloadPlans({ silent: true });
  });
  // Un pago no publica `plan.updated`; el `chargeState` de sus pasos sí cambia.
  useAppEvents(["charge.updated", "payment.verified"], (e) => {
    if (e.type === "reset") return;
    const { chargeId } = e.data as { chargeId?: string };
    if ((plans.data?.items ?? []).some((p) => planTouchedByCharge(p, chargeId)))
      void reloadPlans({ silent: true });
  });
  const planById = useMemo(
    () =>
      new Map<string, Plan>((plans.data?.items ?? []).map((p) => [p.id, p])),
    [plans.data],
  );
  const pendingPlans = useMemo(
    () => (plans.data?.items ?? []).filter((p) => p.status === "pending"),
    [plans.data],
  );
  // Mientras no se leen los planes, no se sabe si hay algo por aprobar.
  const pendingCount =
    plans.data && !plans.error
      ? pendingPlans.reduce(
          (n, p) => n + p.steps.filter((st) => st.state === "pending").length,
          0,
        )
      : null;

  // Dónde va la cuenta (clientes, cobros, hoy, calendario, banco), al día con
  // el foco, la vuelta al frente y los eventos: de ahí salen las sugerencias y
  // «Primeros pasos».
  const account = useAccountSignals(pendingCount);
  const steps = firstSteps(account.signals, v);
  const prefs = useFirstStepsPrefs();
  useEffect(() => {
    if (account.operatorId) void loadFirstStepsPrefs(account.operatorId);
  }, [account.operatorId]);
  const seenIncomplete = useRef(false);
  if (sawIncomplete(steps)) seenIncomplete.current = true;
  const [celebrating, setCelebrating] = useState(false);
  const celebrate =
    !!prefs && shouldCelebrate(steps, prefs, seenIncomplete.current);
  useEffect(() => {
    if (!celebrate) return;
    setCelebrating(true);
    updateFirstStepsPrefs({ celebrated: true });
  }, [celebrate]);
  const inMenu = showInMenu(steps);
  useEffect(() => {
    setFirstStepsPending(inMenu);
  }, [inMenu]);
  useEffect(() => () => setFirstStepsPending(false), []);

  // ¿El equipo le debe respuesta? Solo de lo que ella mandó en esta sesión.
  const waiting = sentAt !== null && awaitingReply(messages) && !slow;
  useEffect(() => {
    if (sentAt !== null && !awaitingReply(messages)) setSentAt(null);
  }, [messages, sentAt]);
  useEffect(() => {
    if (sentAt === null) return;
    setSlow(false);
    const t = setTimeout(() => setSlow(true), REPLY_PATIENCE_MS);
    return () => clearTimeout(t);
  }, [sentAt]);
  const last = messages[0];
  useEffect(() => {
    setAnswering(waiting && last ? { text: last.text, at: last.at } : null);
  }, [waiting, last]);
  useEffect(() => () => setAnswering(null), []);

  useAppEvents(["payment.verified"], (e) => {
    if (e.type === "reset") return;
    teamLive.set((p) => ({ ...p, paidAt: Date.now() }));
    setJustPaid(true);
    setHop((n) => n + 1);
  });
  useEffect(() => {
    if (!justPaid) return;
    const t = setTimeout(() => setJustPaid(false), 12_000);
    return () => clearTimeout(t);
  }, [justPaid]);

  const agents = activeAgents({ pendingPlans, waiting, justPaid });

  // Si el evento `chat.message` no llega (flujo SSE mudo), se pide el
  // historial cada 4 s mientras espera; al llegar la respuesta, `waiting` se
  // apaga y se detiene (lib/reply-poll.ts). mergeMessages evita duplicados.
  const waitingRef = useRef(waiting);
  waitingRef.current = waiting;
  const loadLatestRef = useRef<() => Promise<void>>(async () => {});

  const loadLatest = useCallback(async () => {
    try {
      const page = await call(
        api.GET("/chat/messages", { params: { query: { limit: 30 } } }),
      );
      setMessages((prev) => mergeMessages(prev, page.items, echoes));
      setCursor((c) => c ?? page.nextCursor);
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }, [echoes]);
  loadLatestRef.current = loadLatest;

  useEffect(() => {
    if (sentAt === null) return;
    return startReplyPoll({
      load: () => loadLatestRef.current(),
      waiting: () => waitingRef.current,
      until: sentAt + REPLY_PATIENCE_MS,
    });
  }, [sentAt]);

  // Con el chat a la vista, el aviso de un mensaje nuevo no se repite como banner.
  useFocusEffect(
    useCallback(() => {
      chatFocus.set(true);
      return () => chatFocus.set(false);
    }, []),
  );

  // Abierto desde un aviso (`?message=`): recarga para mostrar esa respuesta.
  const { message: fromPush } = useLocalSearchParams<{ message?: string }>();
  // biome-ignore lint/correctness/useExhaustiveDependencies: recarga al cambiar el aviso.
  useEffect(() => {
    void loadLatest();
  }, [loadLatest, fromPush]);

  // Una acción rápida deja un mensaje prellenado (`?draft=`): ella lo edita y
  // lo manda; no se envía solo.
  const { draft, t: draftAt } = useLocalSearchParams<{
    draft?: string;
    t?: string;
  }>();
  // biome-ignore lint/correctness/useExhaustiveDependencies: solo cuando llega otro borrador.
  useEffect(() => {
    if (draft) setText(draft);
  }, [draft, draftAt]);

  useAppEvents(["chat.message"], () => {
    void loadLatest();
  });

  // Reacciones del equipo: las que aparecen mientras el chat está abierto
  // saltan; las que ya estaban (al cargar) no.
  const teamFor = useMemo(() => {
    const out = new Map<string, TeamReaction>();
    for (const m of messages) {
      const r = teamReaction(messages, m.id, planById);
      if (r) out.set(m.id, r);
    }
    return out;
  }, [messages, planById]);
  const seen = useRef<Map<string, string> | null>(null);
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    if (loading || !plans.data) return;
    if (seen.current === null) {
      seen.current = new Map(
        [...teamFor].map(([id, r]) => [id, `${r.emoji}${r.agent}`]),
      );
      return;
    }
    const added: string[] = [];
    for (const [id, r] of teamFor) {
      const sig = `${r.emoji}${r.agent}`;
      if (seen.current.get(id) !== sig) added.push(id);
      seen.current.set(id, sig);
    }
    if (added.length) {
      setFresh(new Set(added));
      setHop((n) => n + 1);
    }
  }, [teamFor, loading, plans.data]);

  async function loadOlder() {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await call(
        api.GET("/chat/messages", { params: { query: { cursor, limit: 30 } } }),
      );
      setMessages((prev) => mergeMessages(prev, page.items, echoes));
      setCursor(page.nextCursor);
    } catch {
      // Se reintenta al volver a llegar arriba.
    } finally {
      setLoadingMore(false);
    }
  }

  async function deliver(body: string) {
    // Cada envío lleva su clientId; un reintento manda otro (es otro mensaje).
    const cid = newClientId();
    const local: ShownMessage = {
      id: localId(cid),
      clientId: cid,
      role: "operadora",
      channel: "app",
      text: body,
      status: "queued",
      at: new Date().toISOString(),
    };
    setMessages((prev) => mergeMessages(prev, [local], echoes));
    setSentAt(Date.now());
    setError(null);
    try {
      const msg = await call(
        api.POST("/chat/messages", { body: { text: body, clientId: cid } }),
      );
      echoes.set(cid, msg.id);
      setMessages((prev) => mergeMessages(prev, [msg], echoes));
    } catch {
      setMessages((prev) =>
        prev.map((m) => (m.id === local.id ? { ...m, sendFailed: true } : m)),
      );
    }
  }

  function send() {
    const body = text.trim();
    if (!body) return;
    setText("");
    setPicking(null);
    void deliver(body);
  }

  function retry(m: ShownMessage) {
    if (isLocal(m)) {
      // Nunca llegó: se quita y se manda de nuevo.
      setMessages((prev) => prev.filter((x) => x.id !== m.id));
    } else {
      setRetried((p) => new Set(p).add(m.id));
    }
    void deliver(m.text);
  }

  function runStep(step: FirstStep) {
    if (step.action.draft) {
      setText(step.action.draft);
      return;
    }
    if (step.action.href)
      router.push({
        pathname: step.action.href,
        params: step.action.params,
      } as never);
  }

  function runShortcut(c: ChatShortcut) {
    if (c.draft) {
      setText(c.draft);
      return;
    }
    if (c.id === "primer-cliente")
      router.push({ pathname: "/paciente/nuevo", params: { cobrar: "1" } });
    else if (c.href) router.push(c.href as never);
  }

  const empty = !loading && messages.length === 0 && !error;
  // En el chat vacío habla quien tiene el paso que sigue, con su botón.
  const guide = empty ? steps.next : null;
  const covered = guide ? STEP_SHORTCUT[guide.id] : undefined;
  const cardView = prefs
    ? cardMode(steps, prefs, celebrating, seenIncomplete.current)
    : "hidden";
  // Con el chat vacío, la tarjeta y el botón del equipo ya dicen qué sigue:
  // abajo no se repite. Sin tarjeta, solo se quita lo que ofrece el botón.
  const suggestions =
    guide && cardView !== "hidden"
      ? []
      : chatShortcuts({
          signals: account.signals,
          typing: text.trim().length > 0,
          dismissed: covered ? new Set([...dismissed, covered]) : dismissed,
          vocab: v,
        });

  return (
    <KeyboardScreen style={ui.page}>
      <TeamHeader agents={agents} hop={hop} />
      <ChargeNotice
        bank={account.signals.bank}
        canCharge={account.signals.canCharge}
      />
      {cardView !== "hidden" ? (
        <FirstStepsCard
          list={steps}
          mode={cardView}
          onStep={runStep}
          onToggle={() =>
            updateFirstStepsPrefs({
              collapsed: !(prefs?.collapsed ?? false),
            })
          }
          onClose={() => {
            if (celebrating) setCelebrating(false);
            else updateFirstStepsPrefs({ dismissed: true });
          }}
        />
      ) : null}
      {loading ? (
        <Loading />
      ) : messages.length === 0 && error ? (
        <View style={ui.pad}>
          <ErrorBox message={error} onRetry={loadLatest} />
        </View>
      ) : empty ? (
        // Fuera de la lista invertida: así nunca sale volteado (en Android la
        // lista invertida voltea en los dos ejes).
        guide ? (
          <ScrollView
            style={s.emptyScroll}
            contentContainerStyle={s.emptyGuide}
            keyboardShouldPersistTaps="handled"
          >
            <LiveAgent id={guide.agent} size={56} motion="idle" />
            <Text style={s.emptyWho}>{agentById(guide.agent).name}</Text>
            <Text
              style={s.emptySay}
              accessibilityRole="header"
              accessibilityLiveRegion="polite"
            >
              {guide.say}
            </Text>
            <Button
              label={guide.actionLabel}
              hint={
                guide.action.draft
                  ? "Escribe el mensaje por ti; tú lo mandas"
                  : undefined
              }
              onPress={() => runStep(guide)}
              style={s.emptyBtn}
            />
          </ScrollView>
        ) : (
          <View style={s.empty}>
            <LiveAgent id="en-corto" size={72} motion="idle" />
            <Text style={s.emptyTitle} accessibilityRole="header">
              Escríbele a tu equipo.
            </Text>
            <Text style={s.emptyText}>
              Prueba «Cobra mis citas de hoy». Lo que te proponga lo apruebas
              aquí mismo.
            </Text>
          </View>
        )
      ) : (
        <FlatList
          inverted
          data={messages}
          keyExtractor={(m) => m.id}
          extraData={{ reactions, fresh, retried, picking, teamFor }}
          renderItem={({ item }) => (
            <Bubble
              m={item}
              mine={reactions[item.id]}
              team={teamFor.get(item.id) ?? null}
              fresh={fresh.has(item.id)}
              retried={retried.has(item.id)}
              picking={picking === item.id}
              onLongPress={() =>
                setPicking((p) => (p === item.id ? null : item.id))
              }
              onPick={(r) => {
                react(item.id, r);
                setPicking(null);
              }}
              onRetry={() => retry(item)}
            />
          )}
          contentContainerStyle={s.list}
          keyboardShouldPersistTaps="handled"
          onEndReached={loadOlder}
          onEndReachedThreshold={0.3}
          ListHeaderComponent={
            waiting ? (
              <TypingBubble agent="en-corto" />
            ) : sentAt !== null && slow ? (
              <Text style={s.slow} accessibilityLiveRegion="polite">
                Tu equipo está tardando. Te aviso cuando conteste.
              </Text>
            ) : undefined
          }
          ListFooterComponent={
            loadingMore ? <Loading label="Cargando anteriores…" /> : undefined
          }
        />
      )}
      {error && messages.length > 0 ? (
        <Text style={s.error}>{error}</Text>
      ) : null}
      <Suggestions
        items={suggestions}
        onRun={runShortcut}
        onDismiss={(c) => setDismissed((p) => new Set(p).add(c.id))}
      />
      <View style={s.composer}>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder="Escríbele a tu equipo"
          placeholderTextColor={colors.ink3}
          style={s.input}
          multiline
          maxLength={2000}
          // En web el cuadro de varias líneas empieza en una.
          {...(Platform.OS === "web" ? ({ rows: 1 } as object) : {})}
          accessibilityLabel="Mensaje para tu equipo"
        />
        <Dictate
          text={text}
          onText={setText}
          onDone={(said) => {
            setText("");
            setPicking(null);
            void deliver(said.trim());
          }}
        />
        <Pressable
          onPress={send}
          disabled={!text.trim()}
          accessibilityRole="button"
          accessibilityLabel="Enviar"
          accessibilityState={{ disabled: !text.trim() }}
          style={[s.send, !text.trim() && s.sendOff]}
        >
          <Icon name="enviar" size={22} color={colors.accentInk} />
        </Pressable>
      </View>
    </KeyboardScreen>
  );
}

const s = themed(() =>
  StyleSheet.create({
    list: { padding: 16, gap: 14, flexGrow: 1 },
    item: { gap: 6 },
    plan: { alignSelf: "stretch" },
    bubble: {
      maxWidth: "85%",
      borderRadius: radius.bubble,
      paddingHorizontal: 12,
      paddingVertical: 8,
      gap: 4,
    },
    // Burbujas de la marca: la operadora en lima, el equipo en superficie.
    // Burbujas sobrias: el lima queda para la acción y para «¡Ya cayó!».
    out: { alignSelf: "flex-end", backgroundColor: colors.surface2 },
    outFailed: { opacity: 0.75 },
    in: {
      alignSelf: "flex-start",
      backgroundColor: colors.surface,
    },
    // Un hecho del equipo: caja plana con borde fino, a todo el ancho.
    event: {
      alignSelf: "stretch",
      maxWidth: "100%",
      backgroundColor: colors.surface2,
      borderColor: colors.line,
      borderWidth: 1,
      borderRadius: 8,
      paddingVertical: 10,
      gap: 6,
    },
    eventHead: { flexDirection: "row", alignItems: "center", gap: 8 },
    eventWho: { color: colors.ink2, fontSize: 12, fontWeight: "600", flex: 1 },
    eventAt: { color: colors.ink3, fontSize: 12 },
    eventText: { color: colors.ink, fontSize: 15, lineHeight: 21 },
    text: { color: colors.ink, fontSize: 16, lineHeight: 22 },
    textOut: { color: colors.ink },
    meta: { color: colors.ink3, fontSize: 12, alignSelf: "flex-end" },
    metaOut: { color: colors.ink3 },
    reactions: { flexDirection: "row", gap: 6, marginTop: -12 },
    reactionsOut: { alignSelf: "flex-end", marginRight: 8 },
    reactionsIn: { alignSelf: "flex-start", marginLeft: 8 },
    teamReaction: {
      flexDirection: "row",
      alignItems: "center",
      gap: 3,
      paddingLeft: 3,
      paddingRight: 7,
      height: 26,
      borderRadius: 13,
      backgroundColor: colors.surface2,
      borderWidth: 1,
      borderColor: colors.line,
    },
    myReaction: {
      minWidth: 30,
      height: 26,
      borderRadius: 13,
      paddingHorizontal: 6,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surface2,
      borderWidth: 1,
      borderColor: colors.line,
    },
    picker: {
      flexDirection: "row",
      gap: 2,
      padding: 4,
      borderRadius: radius.pill,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.line,
    },
    pick: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: "center",
      justifyContent: "center",
    },
    pickOn: { backgroundColor: colors.accentSoft },
    pickPressed: { backgroundColor: colors.surface2 },
    failRow: {
      alignSelf: "flex-end",
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      maxWidth: "92%",
    },
    failText: { color: colors.danger, fontSize: 13, flexShrink: 1 },
    failDone: { color: colors.ink3 },
    retry: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      minHeight: 44,
      paddingHorizontal: 14,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: colors.danger,
    },
    retryPressed: { backgroundColor: colors.surface2 },
    retryText: { color: colors.ink, fontSize: 14, fontWeight: "700" },
    slow: { color: colors.ink3, fontSize: 13, paddingVertical: 6 },
    empty: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 32,
      gap: 10,
    },
    emptyTitle: {
      color: colors.ink,
      fontSize: 22,
      fontWeight: "700",
      textAlign: "center",
      marginTop: 8,
    },
    emptyText: {
      color: colors.ink2,
      fontSize: 15,
      lineHeight: 22,
      textAlign: "center",
    },
    emptyBtn: { marginTop: 10 },
    emptyScroll: { flex: 1 },
    emptyGuide: {
      flexGrow: 1,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 32,
      paddingVertical: 16,
      gap: 8,
    },
    emptyWho: { color: colors.ink3, fontSize: 13, marginTop: 4 },
    emptySay: {
      color: colors.ink,
      fontSize: 19,
      lineHeight: 26,
      fontWeight: "700",
      textAlign: "center",
    },
    error: {
      color: colors.danger,
      fontSize: 13,
      paddingHorizontal: 20,
      paddingBottom: 6,
    },
    suggestBar: { flexGrow: 0, flexShrink: 0 },
    suggest: { gap: 8, paddingHorizontal: 12, paddingTop: 8 },
    sug: {
      flexDirection: "row",
      alignItems: "center",
      maxWidth: "100%",
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: colors.bg,
    },
    sugPrimary: { backgroundColor: colors.accent, borderColor: colors.accent },
    sugMain: {
      minHeight: 40,
      justifyContent: "center",
      paddingLeft: 14,
      paddingRight: 4,
      flexShrink: 1,
    },
    sugPressed: { opacity: 0.7 },
    sugText: { color: colors.ink2, fontSize: 14, fontWeight: "600" },
    sugTextPrimary: { color: colors.accentInk },
    sugX: {
      width: 30,
      height: 40,
      alignItems: "center",
      justifyContent: "center",
      paddingRight: 4,
    },
    composer: {
      flexDirection: "row",
      gap: 8,
      padding: 12,
      alignItems: "flex-end",
    },
    input: {
      fontFamily: "HankenGrotesk_400Regular",
      flex: 1,
      minHeight: 44,
      maxHeight: 120,
      borderRadius: 22,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.line,
      color: colors.ink,
      fontSize: 16,
      paddingHorizontal: 16,
      paddingTop: 11,
      paddingBottom: 11,
    },
    send: {
      minHeight: 44,
      minWidth: 44,
      borderRadius: 22,
      backgroundColor: colors.accent,
      alignItems: "center",
      justifyContent: "center",
    },
    sendOff: { opacity: 0.45 },
  }),
);
