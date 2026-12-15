// Burbujas de la plática del alta y la bienvenida: cada mensaje del equipo con
// el personaje que lo dice, y los tuyos a la derecha en lima.
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { AGENTS, type AgentId, agentById } from "../lib/agents";
import { colors, radius, themed } from "../theme/tokens";
import { AgentAvatar } from "./AgentAvatar";
import { Text } from "./Text";

export function BotLine({
  from,
  text,
  children,
  showAvatar = true,
}: {
  from: AgentId;
  text?: string;
  children?: ReactNode;
  showAvatar?: boolean;
}) {
  const name = agentById(from).name;
  return (
    <View style={s.bot}>
      <View style={s.avatar}>
        {showAvatar ? (
          <AgentAvatar id={from} size={32} background={colors.bg} />
        ) : null}
      </View>
      <View style={s.botBody}>
        {showAvatar ? <Text style={s.name}>{name}</Text> : null}
        {text ? (
          <View
            style={s.bubbleIn}
            accessible
            accessibilityLabel={`${name}: ${text}`}
          >
            <Text style={s.text}>{text}</Text>
          </View>
        ) : null}
        {children}
      </View>
    </View>
  );
}

export function MyLine({ text }: { text: string }) {
  return (
    <View style={s.bubbleOut} accessible accessibilityLabel={`Tú: ${text}`}>
      <Text style={s.textOut}>{text}</Text>
    </View>
  );
}

/** El equipo completo, cada uno con lo que hace (para la presentación). */
export function TeamCard() {
  return (
    <View style={s.team}>
      {AGENTS.map((a) => (
        <View key={a.id} style={s.member}>
          <AgentAvatar id={a.id} size={36} />
          <View style={s.memberBody}>
            <Text style={s.memberName}>{a.name}</Text>
            <Text style={s.memberDoes} numberOfLines={3}>
              {a.does}
            </Text>
          </View>
        </View>
      ))}
    </View>
  );
}

const s = themed(() =>
  StyleSheet.create({
    bot: { flexDirection: "row", gap: 8, alignItems: "flex-start" },
    avatar: { width: 34, paddingTop: 18 },
    botBody: { flex: 1, gap: 6, alignItems: "flex-start" },
    name: { color: colors.ink3, fontSize: 12, fontWeight: "600" },
    bubbleIn: {
      maxWidth: "100%",
      backgroundColor: colors.surface,
      borderColor: colors.line,
      borderWidth: 1,
      borderRadius: radius.bubble,
      borderTopLeftRadius: 2,
      paddingHorizontal: 12,
      paddingVertical: 9,
    },
    text: { color: colors.ink, fontSize: 16, lineHeight: 22 },
    bubbleOut: {
      alignSelf: "flex-end",
      maxWidth: "80%",
      backgroundColor: colors.accent,
      borderRadius: radius.bubble,
      borderTopRightRadius: 2,
      paddingHorizontal: 12,
      paddingVertical: 9,
    },
    textOut: { color: colors.accentInk, fontSize: 16, lineHeight: 22 },
    team: {
      alignSelf: "stretch",
      backgroundColor: colors.surface,
      borderColor: colors.line,
      borderWidth: 1,
      borderRadius: radius.surface,
      padding: 12,
      gap: 12,
    },
    member: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
    memberBody: { flex: 1, gap: 1 },
    memberName: { color: colors.ink, fontSize: 14, fontWeight: "700" },
    memberDoes: { color: colors.ink2, fontSize: 13, lineHeight: 18 },
  }),
);
