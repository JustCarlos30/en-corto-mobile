// Apariencia: el tema de la app. Se guarda en este teléfono.
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { THEME_PREFS } from "../lib/theme";
import { useTheme } from "../state/theme";
import { colors, PALETTES, radius, themed } from "../theme/tokens";
import { AgentAvatar } from "../ui/AgentAvatar";
import { Section, Title, ui } from "../ui/kit";
import { Text } from "../ui/Text";

function Swatch({ scheme }: { scheme: "dark" | "light" }) {
  const p = PALETTES[scheme];
  return (
    <View style={[s.swatch, { backgroundColor: p.bg, borderColor: p.line }]}>
      <View
        style={[
          s.bubbleIn,
          { backgroundColor: p.surface, borderColor: p.line },
        ]}
      />
      <View style={[s.bubbleOut, { backgroundColor: p.accent }]} />
    </View>
  );
}

export default function Apariencia() {
  const { pref, scheme, setPref } = useTheme();
  return (
    <ScrollView style={ui.page} contentContainerStyle={ui.pad}>
      <Title sub="Se guarda en este teléfono. El lima de En Corto se queda en los dos.">
        Apariencia
      </Title>
      <Section title="Tema">
        <View style={s.list} accessibilityRole="radiogroup">
          {THEME_PREFS.map((o) => {
            const on = pref === o.value;
            return (
              <Pressable
                key={o.value}
                onPress={() => setPref(o.value)}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                accessibilityLabel={`${o.label}. ${o.help}`}
                style={[s.option, on && s.optionOn]}
              >
                {o.value === "system" ? (
                  <View style={s.pair}>
                    <Swatch scheme="dark" />
                    <Swatch scheme="light" />
                  </View>
                ) : (
                  <Swatch scheme={o.value} />
                )}
                <View style={ui.grow}>
                  <Text style={ui.strong}>{o.label}</Text>
                  <Text style={ui.ink3}>{o.help}</Text>
                </View>
                <View style={[s.radio, on && s.radioOn]}>
                  {on ? <View style={s.radioDot} /> : null}
                </View>
              </Pressable>
            );
          })}
        </View>
        <Text style={ui.ink3}>
          Ahora se ve {scheme === "dark" ? "oscuro" : "claro"}
          {pref === "system" ? ", como tu teléfono" : ""}.
        </Text>
      </Section>
      <View style={s.preview}>
        <AgentAvatar id="en-corto" size={56} background={colors.bg} />
        <Text style={ui.ink2}>La pantalla de entrada siempre es oscura.</Text>
      </View>
    </ScrollView>
  );
}

const s = themed(() =>
  StyleSheet.create({
    list: { gap: 10 },
    option: {
      flexDirection: "row",
      alignItems: "center",
      gap: 14,
      minHeight: 72,
      padding: 14,
      borderRadius: radius.surface,
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: colors.surface,
    },
    optionOn: { borderColor: colors.accentText, borderWidth: 2 },
    pair: { flexDirection: "row", gap: 4 },
    swatch: {
      width: 44,
      height: 44,
      borderRadius: 10,
      borderWidth: 1,
      padding: 6,
      gap: 4,
      justifyContent: "center",
    },
    bubbleIn: {
      width: 22,
      height: 8,
      borderRadius: 4,
      borderWidth: 1,
    },
    bubbleOut: { width: 18, height: 8, borderRadius: 4, alignSelf: "flex-end" },
    radio: {
      width: 24,
      height: 24,
      borderRadius: 12,
      borderWidth: 2,
      borderColor: colors.ink3,
      alignItems: "center",
      justifyContent: "center",
    },
    radioOn: { borderColor: colors.accentText },
    radioDot: {
      width: 12,
      height: 12,
      borderRadius: 6,
      backgroundColor: colors.accentText,
    },
    preview: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      marginTop: 28,
    },
  }),
);
