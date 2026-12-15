// El equipo arriba del chat, en un solo renglón: las caras chicas y en qué
// andan. El que está trabajando (escribiendo o con algo por aprobar) va a todo
// color con su cuenta; los demás, apagados. Tocar el renglón abre «Lo que ha
// hecho tu equipo». Mientras no haya actividad se muestra solo En Corto.
import { router } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { agentById } from "../lib/agents";
import { type AgentState, teamStatusLine } from "../lib/team";
import { colors, themed } from "../theme/tokens";
import { AgentAvatar } from "./AgentAvatar";
import { Text } from "./Text";

export function TeamHeader({
  team,
  quiet,
}: {
  team: AgentState[];
  /**
   * Sin actividad todavía (cuenta nueva): solo En Corto, sin el equipo ni
   * «ver lo que ha hecho» (no ha hecho nada).
   */
  quiet?: boolean;
}) {
  if (quiet)
    return (
      <View style={[s.wrap, s.quiet]}>
        <AgentAvatar id="en-corto" size={26} background={colors.bg} />
        <Text style={s.name} accessibilityRole="header">
          En Corto
        </Text>
      </View>
    );
  const line = teamStatusLine(team);
  const busy = team.some((a) => a.activity !== "en-espera");
  return (
    <Pressable
      onPress={() => router.push("/historial")}
      accessibilityRole="button"
      accessibilityLabel={`Tu equipo. ${line}`}
      accessibilityHint="Abre todo lo que ha hecho tu equipo"
      style={({ pressed }) => [s.wrap, pressed && s.pressed]}
    >
      <View style={s.row}>
        {team.map((a) => {
          const on = a.activity !== "en-espera";
          return (
            <View
              key={a.id}
              style={on ? undefined : s.idle}
              accessibilityLabel={agentById(a.id).name}
            >
              <AgentAvatar
                id={a.id}
                size={24}
                background={colors.bg}
                mood={a.activity === "propone" ? "propone" : undefined}
              />
              {a.pending > 0 ? (
                <View style={s.count}>
                  <Text style={s.countText}>{a.pending}</Text>
                </View>
              ) : null}
            </View>
          );
        })}
      </View>
      <Text
        style={[s.line, busy && s.lineBusy]}
        numberOfLines={1}
        accessibilityLiveRegion="polite"
      >
        {line}
      </Text>
    </Pressable>
  );
}

const s = themed(() =>
  StyleSheet.create({
    wrap: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingVertical: 10,
      paddingHorizontal: 16,
      borderBottomWidth: 1,
      borderBottomColor: colors.line,
      minHeight: 48,
    },
    quiet: { gap: 10 },
    pressed: { backgroundColor: colors.surface },
    row: { flexDirection: "row", alignItems: "center", gap: 8 },
    idle: { opacity: 0.35 },
    count: {
      position: "absolute",
      top: -5,
      right: -7,
      minWidth: 16,
      height: 16,
      borderRadius: 8,
      paddingHorizontal: 4,
      backgroundColor: colors.accent,
      alignItems: "center",
      justifyContent: "center",
    },
    countText: { color: colors.accentInk, fontSize: 10, fontWeight: "700" },
    name: { color: colors.ink, fontSize: 16, fontWeight: "700" },
    line: { color: colors.ink3, fontSize: 13, flex: 1 },
    lineBusy: { color: colors.ink2 },
  }),
);
