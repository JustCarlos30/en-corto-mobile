// Chat con En Corto (el equipo). La respuesta no llega en la respuesta HTTP: llega
// como evento `chat.message` y se recarga el historial.
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { api } from "../../api/client";
import { call, errorMessage } from "../../api/errors";
import type { ChatMessage } from "../../api/types";
import { formatDateTime } from "../../lib/format";
import { chatFocus } from "../../state/chat-focus";
import { useAppEvents } from "../../state/events";
import { colors, radius } from "../../theme/tokens";
import { AgentAvatar, AgentTag } from "../../ui/AgentAvatar";
import { Button, Empty, ErrorBox, Loading, ui } from "../../ui/kit";
import { InlinePlan } from "../../ui/PlanCard";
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
      <View style={s.head}>
        <AgentAvatar id="en-corto" size={48} background={colors.bg} />
        <View style={ui.grow}>
          <Text style={s.title} accessibilityRole="header">
            En Corto
          </Text>
          <Text style={ui.ink3}>Lo que proponga, lo apruebas aquí.</Text>
        </View>
        <Button
          label="Tu equipo"
          kind="secondary"
          compact
          hint="Quién hace qué en En Corto"
          onPress={() => router.push("/equipo")}
        />
      </View>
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
              <Empty
                title="Escríbele a En Corto."
                text="Prueba «Cobra mis citas de hoy» o «Recuerda que el anticipo siempre es de $200»."
              />
            </View>
          }
        />
      )}
      {error && messages.length > 0 ? (
        <Text style={s.error}>{error}</Text>
      ) : null}
      <View style={s.composer}>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder="Escribe un mensaje"
          placeholderTextColor={colors.ink3}
          style={s.input}
          multiline
          maxLength={2000}
          accessibilityLabel="Mensaje para En Corto"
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
          <Text style={s.sendText}>{sending ? "…" : "Enviar"}</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  head: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 10,
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  title: { color: colors.ink, fontSize: 26, fontWeight: "700" },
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
  planLinkText: { color: colors.accent, fontWeight: "700", fontSize: 15 },
  typing: { color: colors.ink3, fontSize: 13, paddingVertical: 6 },
  emptyWrap: { transform: [{ scaleY: -1 }] },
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
    paddingHorizontal: 16,
    borderRadius: 22,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  sendOff: { opacity: 0.45 },
  sendText: { color: colors.accentInk, fontWeight: "700", fontSize: 15 },
});
