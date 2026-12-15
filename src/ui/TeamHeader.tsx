// El equipo arriba al centro del chat. Cada personaje se ve como en la landing;
// el que está trabajando (escribiendo o con algo por aprobar) sube y lleva aro
// lima. Tocar todo el bloque abre «Lo que ha hecho tu equipo». Mientras no
// haya actividad se muestra solo En Corto.
import { router } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { agentById } from "../lib/agents";
import { type AgentState, teamStatusLine } from "../lib/team";
import { colors, radius, themed } from "../theme/tokens";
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
        <AgentAvatar id="en-corto" size={36} background={colors.surface} />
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
          const center = a.id === "en-corto";
          return (
            <View
              key={a.id}
              style={[s.slot, center && s.center, on && s.on]}
              accessibilityLabel={agentById(a.id).name}
            >
              <AgentAvatar
                id={a.id}
                size={center ? 44 : 30}
                background={on ? colors.accentSoft : colors.surface}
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
      <Text style={s.name}>Tu equipo</Text>
      <Text
        style={[s.line, busy && s.lineBusy]}
        numberOfLines={2}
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
      alignItems: "center",
      paddingTop: 12,
      paddingBottom: 10,
      paddingHorizontal: 16,
      gap: 2,
      borderBottomWidth: 1,
      borderBottomColor: colors.line,
      minHeight: 44,
    },
    quiet: { flexDirection: "row", justifyContent: "center", gap: 10 },
    pressed: { backgroundColor: colors.surface },
    row: {
      flexDirection: "row",
      alignItems: "flex-end",
      justifyContent: "center",
      gap: 6,
      marginBottom: 4,
    },
    slot: {
      padding: 5,
      borderRadius: radius.pill,
      backgroundColor: colors.surface,
      borderWidth: 2,
      borderColor: colors.line,
    },
    center: { padding: 7 },
    on: {
      borderColor: colors.accentText,
      backgroundColor: colors.accentSoft,
      transform: [{ translateY: -4 }],
    },
    count: {
      position: "absolute",
      top: -6,
      right: -6,
      minWidth: 20,
      height: 20,
      borderRadius: 10,
      paddingHorizontal: 5,
      backgroundColor: colors.accent,
      alignItems: "center",
      justifyContent: "center",
    },
    countText: { color: colors.accentInk, fontSize: 11, fontWeight: "700" },
    name: { color: colors.ink, fontSize: 17, fontWeight: "700" },
    line: { color: colors.ink3, fontSize: 13, textAlign: "center" },
    lineBusy: { color: colors.accentText, fontWeight: "600" },
  }),
);
