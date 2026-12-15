// Banner dentro de la app para un aviso que llega con la app abierta. Tocarlo
// abre lo mismo que el aviso del sistema; se va solo a los pocos segundos.
import { Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { push, usePushBanner } from "../push";
import { useDrawerOpen } from "../state/drawer";
import { paidMoments, usePaidMoment } from "../state/paid";
import { colors, radius, themed } from "../theme/tokens";
import { Text } from "./Text";

export function PushBanner() {
  const banner = usePushBanner();
  const insets = useSafeAreaInsets();
  usePaidMoment(); // se vuelve a evaluar cuando cambia el «¡Ya cayó!»
  const drawerOpen = useDrawerOpen();
  // Con el menú abierto el banner no lo tapa; sigue vigente al cerrarlo.
  if (!banner || drawerOpen) return null;
  const paid = banner.data.type === "payment.verified";
  // Un pago que ya se celebra a pantalla completa no repite el aviso.
  if (
    banner.data.type === "payment.verified" &&
    banner.data.chargeId &&
    paidMoments.has(banner.data.chargeId)
  )
    return null;
  return (
    <View
      pointerEvents="box-none"
      style={[s.wrap, { top: insets.top + 8 }]}
      accessibilityLiveRegion="polite"
    >
      {/* Abrir y cerrar son hermanos: un botón dentro de otro no es válido. */}
      <View style={[s.card, paid && s.paid]}>
        <Pressable
          onPress={() => push.openBanner()}
          accessibilityRole="button"
          accessibilityLabel={`${banner.title}. ${banner.body}`}
          accessibilityHint={banner.action}
          style={s.open}
        >
          <View style={s.text}>
            <Text style={[s.title, paid && s.titlePaid]} numberOfLines={1}>
              {banner.title}
            </Text>
            {banner.body ? (
              <Text style={s.body} numberOfLines={2}>
                {banner.body}
              </Text>
            ) : null}
          </View>
          <Text style={s.action}>{banner.action}</Text>
        </Pressable>
        <Pressable
          onPress={() => push.dismiss()}
          accessibilityRole="button"
          accessibilityLabel="Cerrar aviso"
          style={s.closeBtn}
        >
          <Text style={s.close}>×</Text>
        </Pressable>
      </View>
    </View>
  );
}

const s = themed(() =>
  StyleSheet.create({
    wrap: { position: "absolute", left: 12, right: 12, zIndex: 100 },
    card: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      backgroundColor: colors.surface,
      borderColor: colors.line,
      borderWidth: 1,
      borderRadius: radius.surface,
      paddingVertical: 12,
      paddingHorizontal: 14,
    },
    open: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12 },
    paid: { borderColor: colors.accent },
    text: { flex: 1, gap: 2 },
    title: { color: colors.ink, fontSize: 15, fontWeight: "700" },
    titlePaid: { color: colors.accentText },
    body: { color: colors.ink2, fontSize: 14 },
    action: { color: colors.accentText, fontSize: 14, fontWeight: "600" },
    closeBtn: {
      width: 44,
      height: 44,
      alignItems: "center",
      justifyContent: "center",
      marginRight: -8,
    },
    close: { color: colors.ink2, fontSize: 24, lineHeight: 26 },
  }),
);
