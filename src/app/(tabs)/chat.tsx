// Chat con En Corto (el equipo). La respuesta no llega en la respuesta HTTP: llega
// como evento `chat.message` y se recarga el historial.
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { api } from "../../api/client";
import { call, errorMessage } from "../../api/errors";
import type { ChatMessage } from "../../api/types";
import { useApi } from "../../hooks/useApi";
import { CHAT_SHORTCUTS } from "../../lib/chat-shortcuts";
import { formatDateTime } from "../../lib/format";
import { teamActivity } from "../../lib/team";
import { FIRST_CHAT_COPY } from "../../lib/welcome-copy";
import { chatFocus } from "../../state/chat-focus";
import { useAppEvents } from "../../state/events";
import { colors, radius, themed } from "../../theme/tokens";
import { AgentTag } from "../../ui/AgentAvatar";
import { Icon } from "../../ui/Icon";
import { Button, Empty, ErrorBox, Loading, ui } from "../../ui/kit";
import { InlinePlan } from "../../ui/PlanCard";
import { TeamHeader } from "../../ui/TeamHeader";
import { Text } from "../../ui/Text";

/** Junta páginas sin repetir, más reciente primero. */
function merge(a: ChatMessage[], b: ChatMessage[]): ChatMessage[] {
  const byId = new Map<string, ChatMessage>();
  for (const m of [...a, ...b]) byId.set(m.id, { ...byId.get(m.id), ...m });
  return [...byId.values()].sort((x, y) => y.at.localeCompare(x.at));
}

const clientId = () =>
  `app-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

function Bubble({ m }: { m: ChatMessage }) {
  const mine = m.role === "operadora";
  const meta = [
    formatDateTime(m.at),
    m.status === "queued"
      ? "Enviando…"
      : m.status === "failed"
        ? "No se pudo procesar"
        : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <View style={s.item}>
      <View
        style={[s.bubble, mine ? s.out : s.in]}
        accessible
        accessibilityLabel={`${mine ? "Tú" : "En Corto"}: ${m.text}. ${meta}`}
      >
        {mine ? null : <AgentTag id="en-corto" background={colors.surface} />}
        <Text style={[s.text, mine && s.textOut]}>{m.text}</Text>
        {m.planId ? (
          <Pressable
            onPress={() =>
              router.push({
                pathname: "/planes",
                params: { plan: m.planId as string },
              })
            }
            accessibilityRole="link"
            accessibilityLabel="Ver lo que propone, por aprobar"
            style={s.planLink}
          >
            <Text style={s.planLinkText}>Ver por aprobar →</Text>
          </Pressable>
        ) : null}
        <Text
          style={[
            s.meta,
            mine && s.metaOut,
            m.status === "failed" && s.metaBad,
          ]}
        >
          {meta}
        </Text>
      </View>
      {m.planId ? (
        <View style={s.plan}>
          <InlinePlan planId={m.planId} />
        </View>
      ) : null}
    </View>
  );
}

export default function Chat() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const pending = useRef<string | null>(null);
  // Lo por aprobar dice quién del equipo está trabajando (arriba al centro).
  const pendingPlans = useApi(
    () =>
      call(
        api.GET("/plans", {
          params: { query: { status: "pending", limit: 50 } },
        }),
      ),
    [],
  );
  const reloadPending = pendingPlans.reload;
  useFocusEffect(
    useCallback(() => {
      void reloadPending({ silent: true });
    }, [reloadPending]),
  );
  useAppEvents(["plan.created", "plan.updated"], () => {
    void reloadPending({ silent: true });
  });
  // Sin pacientes (cuenta nueva) el primer paso es agregar uno.
  const patients = useApi(
    () => call(api.GET("/patients", { params: { query: { limit: 1 } } })),
    [],
  );
  const reloadPatients = patients.reload;
  useFocusEffect(
    useCallback(() => {
      void reloadPatients({ silent: true });
    }, [reloadPatients]),
  );
  const noPatients = patients.data?.items.length === 0;
  const team = teamActivity(pendingPlans.data?.items ?? [], waiting);
  const pendingCount = team.reduce((n, a) => n + a.pending, 0);

  const loadLatest = useCallback(async () => {
    try {
      const page = await call(
        api.GET("/chat/messages", { params: { query: { limit: 30 } } }),
      );
      setMessages((prev) => merge(prev, page.items));
      setCursor((c) => c ?? page.nextCursor);
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }, []);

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

  useAppEvents(["chat.message"], (e) => {
    if (
      e.type === "chat.message" &&
      "role" in e.data &&
      e.data.role === "asistente"
    )
      setWaiting(false);
    void loadLatest();
  });

  async function loadOlder() {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await call(
        api.GET("/chat/messages", { params: { query: { cursor, limit: 30 } } }),
      );
      setMessages((prev) => merge(prev, page.items));
      setCursor(page.nextCursor);
    } catch {
      // Se reintenta al volver a llegar arriba.
    } finally {
      setLoadingMore(false);
    }
  }

  // Sin actividad todavía: ni el equipo ni su historial (no ha hecho nada).
  const quiet = messages.length === 0 && pendingCount === 0 && !waiting;

  async function send() {
    const body = text.trim();
    if (!body || sending) return;
    pending.current ??= clientId();
    setSending(true);
    setError(null);
    try {
      const msg = await call(
        api.POST("/chat/messages", {
          body: { text: body, clientId: pending.current },
        }),
      );
      pending.current = null;
      setText("");
      setWaiting(true);
      setMessages((prev) => merge(prev, [msg]));
    } catch (e) {
      // El mismo clientId se reusa al reintentar: no se encola dos veces.
      setError(errorMessage(e));
    } finally {
      setSending(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={ui.page}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={90}
    >
      <TeamHeader team={team} quiet={quiet} />
      {loading ? (
        <Loading />
      ) : messages.length === 0 && error ? (
        <View style={ui.pad}>
          <ErrorBox message={error} onRetry={loadLatest} />
        </View>
      ) : (
        <FlatList
          inverted
          data={messages}
          keyExtractor={(m) => m.id}
          renderItem={({ item }) => <Bubble m={item} />}
          contentContainerStyle={s.list}
          onEndReached={loadOlder}
          onEndReachedThreshold={0.3}
          ListHeaderComponent={
            waiting ? (
              <Text style={s.typing} accessibilityLiveRegion="polite">
                En Corto está escribiendo…
              </Text>
            ) : undefined
          }
          ListFooterComponent={
            loadingMore ? <Loading label="Cargando anteriores…" /> : undefined
          }
          ListEmptyComponent={
            <View style={s.emptyWrap}>
              {noPatients ? (
                <Empty>
                  <Button
                    label={FIRST_CHAT_COPY.addPatient}
                    onPress={() =>
                      router.push({
                        pathname: "/paciente/nuevo",
                        params: { cobrar: "1" },
                      })
                    }
                    style={s.emptyBtn}
                  />
                </Empty>
              ) : (
                <Empty
                  title="Escríbele a En Corto."
                  text="Prueba «Cobra mis citas de hoy». Lo que te proponga lo apruebas aquí mismo."
                />
              )}
            </View>
          }
        />
      )}
      {error && messages.length > 0 ? (
        <Text style={s.error}>{error}</Text>
      ) : null}
      <View style={s.shortcutsBar}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={s.shortcuts}
          keyboardShouldPersistTaps="handled"
        >
          {CHAT_SHORTCUTS.filter((c) => !(noPatients && c.draft)).map((c) => {
            const label =
              c.href === "/planes" && pendingCount > 0
                ? `${c.label} · ${pendingCount}`
                : c.label;
            return (
              <Pressable
                key={c.label}
                onPress={() =>
                  c.draft ? setText(c.draft) : router.push(c.href as never)
                }
                accessibilityRole="button"
                accessibilityLabel={label}
                accessibilityHint={
                  c.draft ? "Escribe el mensaje por ti" : "Abre"
                }
                style={({ pressed }) => [s.short, pressed && s.shortPressed]}
              >
                <Text style={s.shortText}>{label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
        {/* Se desliza: el borde se desvanece para que se note que hay más. */}
        <View style={s.fade} pointerEvents="none">
          {[0.2, 0.45, 0.7, 0.92].map((o) => (
            <View key={o} style={[s.fadeStep, { opacity: o }]} />
          ))}
        </View>
      </View>
      <View style={s.composer}>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder={quiet ? "Escríbele a En Corto" : "Escríbele a tu equipo"}
          placeholderTextColor={colors.ink3}
          style={s.input}
          multiline
          maxLength={2000}
          accessibilityLabel="Mensaje para tu equipo"
        />
        <Pressable
          onPress={send}
          disabled={!text.trim() || sending}
          accessibilityRole="button"
          accessibilityLabel="Enviar"
          accessibilityState={{
            disabled: !text.trim() || sending,
            busy: sending,
          }}
          style={[s.send, (!text.trim() || sending) && s.sendOff]}
        >
          {sending ? (
            <Text style={s.sendText}>…</Text>
          ) : (
            <Icon name="enviar" size={22} color={colors.accentInk} />
          )}
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const s = themed(() =>
  StyleSheet.create({
    shortcutsBar: { flexGrow: 0, flexShrink: 0 },
    shortcuts: { gap: 8, paddingLeft: 12, paddingRight: 40, paddingTop: 8 },
    fade: {
      position: "absolute",
      right: 0,
      top: 0,
      bottom: 0,
      width: 32,
      flexDirection: "row",
    },
    fadeStep: { flex: 1, backgroundColor: colors.bg },
    short: {
      minHeight: 40,
      justifyContent: "center",
      paddingHorizontal: 14,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: colors.surface,
    },
    shortPressed: { borderColor: colors.ink3 },
    shortText: { color: colors.ink, fontSize: 14, fontWeight: "600" },
    list: { padding: 16, gap: 12, flexGrow: 1 },
    item: { gap: 8 },
    plan: { alignSelf: "stretch" },
    bubble: {
      maxWidth: "85%",
      borderRadius: radius.bubble,
      paddingHorizontal: 12,
      paddingVertical: 8,
      gap: 4,
    },
    // Burbujas de la marca: la operadora en lima, En Corto en superficie.
    out: { alignSelf: "flex-end", backgroundColor: colors.accent },
    in: {
      alignSelf: "flex-start",
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.line,
    },
    text: { color: colors.ink, fontSize: 16, lineHeight: 22 },
    textOut: { color: colors.accentInk },
    meta: { color: colors.ink2, fontSize: 12, alignSelf: "flex-end" },
    metaOut: { color: colors.accentInk, opacity: 0.7 },
    metaBad: { color: colors.danger },
    planLink: { paddingVertical: 4 },
    planLinkText: { color: colors.accentText, fontWeight: "700", fontSize: 15 },
    typing: { color: colors.ink3, fontSize: 13, paddingVertical: 6 },
    emptyWrap: { transform: [{ scaleY: -1 }] },
    emptyBtn: { marginTop: 10, alignSelf: "flex-start" },
    error: {
      color: colors.danger,
      fontSize: 13,
      paddingHorizontal: 20,
      paddingBottom: 6,
    },
    composer: {
      flexDirection: "row",
      gap: 8,
      padding: 12,
      borderTopWidth: 1,
      borderTopColor: colors.line,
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
    sendText: { color: colors.accentInk, fontWeight: "700", fontSize: 15 },
  }),
);
