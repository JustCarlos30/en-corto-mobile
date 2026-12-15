// Renglón de menú: ícono, nombre, una línea de ayuda y flecha. Sin `onPress`
// es «Próximamente»: se ve, se lee, pero no se toca.
import { Pressable, StyleSheet, View } from "react-native";
import { colors, radius, themed } from "../theme/tokens";
import { Icon, type IconName } from "./Icon";
import { Chip } from "./kit";
import { Text } from "./Text";

export function MenuRow({
  icon,
  label,
  help,
  onPress,
  right,
  soon,
}: {
  icon: IconName;
  label: string;
  help?: string;
  onPress?: () => void;
  right?: string;
  /** Visible pero apagado, con la etiqueta «Próximamente». */
  soon?: boolean;
}) {
  const body = (
    <>
      <View style={[s.icon, soon && s.iconSoon]}>
        <Icon name={icon} size={20} color={soon ? colors.ink3 : colors.ink} />
      </View>
      <View style={s.body}>
        <Text style={[s.label, soon && s.labelSoon]}>{label}</Text>
        {help ? <Text style={s.help}>{help}</Text> : null}
      </View>
      {soon ? (
        <Chip label="Próximamente" />
      ) : right ? (
        <Text style={s.right}>{right}</Text>
      ) : null}
      {onPress ? <Icon name="chevron" size={18} color={colors.ink3} /> : null}
    </>
  );
  if (!onPress || soon)
    return (
      <View
        style={s.row}
        accessible
        accessibilityLabel={`${label}${soon ? ", próximamente" : ""}. ${help ?? ""}`}
        accessibilityState={{ disabled: true }}
      >
        {body}
      </View>
    );
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={help}
      style={({ pressed }) => [s.row, pressed && s.pressed]}
    >
      {body}
    </Pressable>
  );
}

const s = themed(() =>
  StyleSheet.create({
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      minHeight: 60,
      paddingVertical: 10,
      paddingHorizontal: 14,
    },
    pressed: { backgroundColor: colors.surface2 },
    icon: {
      width: 38,
      height: 38,
      borderRadius: 12,
      backgroundColor: colors.surface2,
      alignItems: "center",
      justifyContent: "center",
    },
    iconSoon: { opacity: 0.7 },
    body: { flex: 1, gap: 2 },
    label: { color: colors.ink, fontSize: 16, fontWeight: "600" },
    labelSoon: { color: colors.ink2 },
    help: { color: colors.ink3, fontSize: 13, lineHeight: 18 },
    right: { color: colors.ink2, fontSize: 13, fontWeight: "600" },
  }),
);

/** Caja que agrupa renglones de menú. */
export function MenuGroup({ children }: { children: React.ReactNode }) {
  return <View style={g.box}>{children}</View>;
}

const g = themed(() =>
  StyleSheet.create({
    box: {
      backgroundColor: colors.surface,
      borderColor: colors.line,
      borderWidth: 1,
      borderRadius: radius.surface,
      overflow: "hidden",
    },
  }),
);
