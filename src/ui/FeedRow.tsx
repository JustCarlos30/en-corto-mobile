// Un renglón del Feed: quién lo trae (su personaje), qué cayó y cuándo.
import { router } from "expo-router";
import { StyleSheet, View } from "react-native";
import { agentById } from "../lib/agents";
import type { FeedItem } from "../lib/feed";
import { formatDateTime, relativeAgo } from "../lib/format";
import { colors, radius, themed } from "../theme/tokens";
import { AgentAvatar } from "./AgentAvatar";
import { Card, Chip } from "./kit";
import { Text } from "./Text";

const CHIP: Partial<Record<FeedItem["kind"], string>> = {
  "charge-sent": "Esperando al banco",
  "charge-expired": "Vencido",
  "charge-rejected": "Rechazado",
  "charge-cancelled": "Cancelado",
  "charge-unknown": "Por confirmar",
  "move-request": "Por aprobar",
};

export function openFeedItem(i: FeedItem) {
  if (i.planId && (i.kind === "move-request" || i.kind === "alert"))
    router.push({ pathname: "/planes", params: { plan: i.planId } });
  else if (i.chargeId) router.push(`/cobro/${i.chargeId}`);
  else if (i.planId) router.push("/historial");
}

export function FeedRow({ item, now }: { item: FeedItem; now: Date }) {
  const paid = item.kind === "paid";
  const chip = CHIP[item.kind];
  const when = relativeAgo(item.at, now);
  return (
    <Card
      onPress={() => openFeedItem(item)}
      label={`${item.title}. ${item.text}. ${formatDateTime(item.at)}. Lo trae ${agentById(item.agent).name}.`}
      style={s.card}
    >
      <View style={s.row}>
        <AgentAvatar id={item.agent} size={34} />
        <View style={s.body}>
          <View style={s.head}>
            <Text style={[s.title, paid && s.titlePaid]} numberOfLines={1}>
              {item.title}
            </Text>
            {item.unseen ? <View style={s.dot} /> : null}
            <Text style={s.when}>{when}</Text>
          </View>
          <Text style={s.text}>{item.text}</Text>
          {chip ? (
            <View style={s.chip}>
              <Chip label={chip} tone={item.tone} />
            </View>
          ) : null}
        </View>
      </View>
    </Card>
  );
}

const s = themed(() =>
  StyleSheet.create({
    // Renglones sobre el fondo, separados por una línea: «¡Ya cayó!» se
    // distingue por su título en lima, no por una caja.
    card: {
      backgroundColor: "transparent",
      borderWidth: 0,
      borderBottomWidth: 1,
      borderRadius: 0,
      paddingHorizontal: 4,
      paddingVertical: 14,
    },
    row: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
    body: { flex: 1, gap: 3 },
    head: { flexDirection: "row", alignItems: "center", gap: 6 },
    title: {
      color: colors.ink,
      fontSize: 16,
      fontWeight: "700",
      flexShrink: 1,
    },
    titlePaid: { color: colors.accentText },
    when: { color: colors.ink3, fontSize: 12, marginLeft: "auto" },
    dot: {
      width: 8,
      height: 8,
      borderRadius: radius.pill,
      backgroundColor: colors.danger,
    },
    text: { color: colors.ink2, fontSize: 14, lineHeight: 20 },
    chip: { marginTop: 4 },
  }),
);
