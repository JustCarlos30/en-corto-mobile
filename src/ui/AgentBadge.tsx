// El agente en chico: un círculo del mismo tamaño para todos, con el ícono de
// su oficio en el mismo trazo. Los personajes completos se quedan para donde
// hay espacio (la cabecera del chat, «Quién es quién»); en listas y pasos, a 24
// puntos, eran manchas de formas y colores distintos.
import { StyleSheet, View } from "react-native";
import type { AgentId } from "../lib/agents";
import { colors, themed } from "../theme/tokens";
import { Icon, type IconName } from "./Icon";

export const AGENT_ICON: Record<AgentId, IconName> = {
  "en-corto": "equipo",
  agenda: "agenda",
  recordatorio: "avisos",
  banco: "banco",
  memoria: "memoria",
  quien: "pacientes",
};

export function AgentBadge({ id, size = 28 }: { id: AgentId; size?: number }) {
  // En Corto es quien te habla: el único con el lima de la marca.
  const lead = id === "en-corto";
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        s.badge,
        lead && s.lead,
        { width: size, height: size, borderRadius: size / 2 },
      ]}
    >
      <Icon
        name={AGENT_ICON[id]}
        size={Math.round(size * 0.57)}
        color={lead ? colors.accentText : colors.ink2}
      />
    </View>
  );
}

const s = themed(() =>
  StyleSheet.create({
    badge: {
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surface2,
    },
    lead: { backgroundColor: colors.accentSoft },
  }),
);
