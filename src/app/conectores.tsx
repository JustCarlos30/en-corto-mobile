// Conectores: lo que tu equipo usa para trabajar. Los reales con su estado real
// (la cuenta bancaria para CoDi en pey y Google Calendar); WhatsApp es como
// llegas a tus pacientes y no se conecta desde aquí; lo demás es «Próximamente».
import { ScrollView, StyleSheet, View } from "react-native";
import { colors, themed } from "../theme/tokens";
import { BankCard } from "../ui/BankCard";
import { CalendarCard } from "../ui/CalendarCard";
import { Icon, type IconName } from "../ui/Icon";
import { Card, Chip, Section, Title, ui } from "../ui/kit";
import { MenuGroup, MenuRow } from "../ui/MenuRow";
import { Text } from "../ui/Text";

const SOON: { icon: IconName; label: string; help: string }[] = [
  {
    icon: "gmail",
    label: "Gmail",
    help: "Para que tu equipo lea correos de tus pacientes. Todavía no existe.",
  },
  {
    icon: "drive",
    label: "Google Drive",
    help: "Para guardar comprobantes y notas. Todavía no existe.",
  },
];

function Head({
  icon,
  title,
  sub,
}: {
  icon: IconName;
  title: string;
  sub: string;
}) {
  return (
    <View style={s.head}>
      <View style={s.icon}>
        <Icon name={icon} size={20} />
      </View>
      <View style={ui.grow}>
        <Text style={ui.strong}>{title}</Text>
        <Text style={ui.ink3}>{sub}</Text>
      </View>
    </View>
  );
}

export default function Conectores() {
  return (
    <ScrollView style={ui.page} contentContainerStyle={ui.pad}>
      <Title sub="Con esto trabaja tu equipo. Nada se conecta sin que tú lo autorices.">
        Conectores
      </Title>

      <Section title="Tu banco">
        <Head
          icon="banco"
          title="Cuenta para cobrar con CoDi"
          sub="Tu CLABE registrada con el banco (pey). Ahí caen tus cobros."
        />
        <BankCard />
      </Section>

      <Section title="Tu calendario">
        <CalendarCard />
      </Section>

      <Section title="Tus pacientes">
        <Card style={ui.gapS}>
          <View style={s.row}>
            <Head
              icon="whatsapp"
              title="WhatsApp"
              sub="Tus pacientes no instalan nada."
            />
          </View>
          <Text style={ui.ink2}>
            Tu equipo les escribe por WhatsApp: el cobro CoDi, los recordatorios
            y los cambios de cita. Solo a quien dio permiso, y nada sale sin tu
            sí. No hay que conectar nada aquí.
          </Text>
          <Chip label="Así funciona" tone="wait" />
        </Card>
      </Section>

      <Section title="Próximamente">
        <MenuGroup>
          {SOON.map((x, i) => (
            <View key={x.label} style={i > 0 ? s.sep : undefined}>
              <MenuRow icon={x.icon} label={x.label} help={x.help} soon />
            </View>
          ))}
        </MenuGroup>
      </Section>
    </ScrollView>
  );
}

const s = themed(() =>
  StyleSheet.create({
    head: { flexDirection: "row", alignItems: "center", gap: 12 },
    row: { flexDirection: "row" },
    icon: {
      width: 38,
      height: 38,
      borderRadius: 12,
      backgroundColor: colors.surface2,
      alignItems: "center",
      justifyContent: "center",
    },
    sep: { borderTopWidth: 1, borderTopColor: colors.line },
  }),
);
