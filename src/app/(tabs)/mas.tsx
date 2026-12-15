// «Más»: el mismo menú de la izquierda como pantalla. Ya no es pestaña; queda
// para enlaces viejos a «/mas».
import { router } from "expo-router";
import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { errorMessage } from "../../api/errors";
import { drawerMenu } from "../../lib/navigation";
import { useUnreadAlerts } from "../../state/alerts";
import { useAuth } from "../../state/auth";
import { useVocab } from "../../state/business";
import { colors, themed } from "../../theme/tokens";
import { Button, ErrorBox, Section, Title, ui } from "../../ui/kit";
import { MenuGroup, MenuRow } from "../../ui/MenuRow";
import { Text } from "../../ui/Text";

export default function Mas() {
  const { logout } = useAuth();
  const unread = useUnreadAlerts();
  const menu = drawerMenu(useVocab());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function exit() {
    setBusy(true);
    setError(null);
    try {
      await logout();
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <ScrollView style={ui.page} contentContainerStyle={ui.pad}>
      <Title sub="Todo lo demás. También se lo puedes pedir a tu equipo en el chat.">
        Más
      </Title>
      {menu.map((sec) => (
        <Section key={sec.title} title={sec.title}>
          <MenuGroup>
            {sec.items.map((it, i) => (
              <View key={it.label} style={i > 0 ? s.sep : undefined}>
                <MenuRow
                  icon={it.icon}
                  label={it.label}
                  help={it.help}
                  soon={!it.href}
                  right={
                    it.href === "/avisos" && unread > 0
                      ? `${unread} nuevos`
                      : undefined
                  }
                  onPress={
                    it.href ? () => router.push(it.href as never) : undefined
                  }
                />
              </View>
            ))}
          </MenuGroup>
        </Section>
      ))}
      <View style={s.logout}>
        {error ? <ErrorBox message={error} /> : null}
        <Button
          label="Cerrar sesión"
          kind="danger"
          onPress={exit}
          busy={busy}
        />
        <Text style={s.foot}>
          Nada que mueva dinero o le escriba a tus clientes pasa sin tu sí.
        </Text>
      </View>
    </ScrollView>
  );
}

const s = themed(() =>
  StyleSheet.create({
    sep: { borderTopWidth: 1, borderTopColor: colors.line },
    logout: { marginTop: 32, gap: 12 },
    foot: { color: colors.ink3, fontSize: 13, textAlign: "center" },
  }),
);
