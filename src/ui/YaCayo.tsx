// «¡Ya cayó!»: el banco confirmó un pago. Pantalla completa, corta y sin
// adornos; se puede cerrar y lleva al cobro. Solo sale con confirmación del
// banco (`payment.verified`), nunca por un «ya pagué» del paciente.
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  Modal,
  StyleSheet,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "../api/client";
import { call } from "../api/errors";
import { useApi } from "../hooks/useApi";
import { dayLabel, daySummary } from "../lib/agenda";
import { formatMoney, mxDay } from "../lib/format";
import { isFresh, type PaidInfo } from "../lib/paid-moment";
import { useAppEvents } from "../state/events";
import { paidMoments, usePaidMoment } from "../state/paid";
import { colors, themed } from "../theme/tokens";
import { AgentAvatar } from "./AgentAvatar";
import { Button } from "./kit";
import { Text } from "./Text";

/** Respeta «reducir movimiento» del sistema. */
function useReducedMotion(): boolean | null {
  const [reduced, setReduced] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((v) => live && setReduced(v))
      .catch(() => live && setReduced(false));
    const sub = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      setReduced,
    );
    return () => {
      live = false;
      sub.remove();
    };
  }, []);
  return reduced;
}

function Moment({ info }: { info: PaidInfo }) {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const fade = useRef(new Animated.Value(0)).current;
  const rise = useRef(new Animated.Value(0)).current;

  // El cobro y cuántos van ese día. El evento ya trae alias y monto; un push no.
  const detail = useApi(async () => {
    const charge = await call(
      api.GET("/charges/{id}", { params: { path: { id: info.chargeId } } }),
    );
    const day = mxDay(new Date(charge.appointmentAt));
    const agenda = await call(
      api.GET("/agenda", { params: { query: { day } } }),
    )
      .then((a) => ({ day, ...daySummary(a.items) }))
      .catch(() => null);
    return { charge, agenda };
  }, [info.chargeId]);

  const charge = detail.data?.charge;
  const agenda = detail.data?.agenda;

  // Un push de un cobro que el banco todavía no confirma no se celebra.
  useEffect(() => {
    if (info.source === "push" && charge && charge.status !== "verified")
      paidMoments.dismiss();
  }, [info.source, charge]);

  useEffect(() => {
    if (reduced === null) return;
    if (reduced) {
      fade.setValue(1);
      rise.setValue(1);
      return;
    }
    Animated.parallel([
      Animated.timing(fade, {
        toValue: 1,
        duration: 220,
        useNativeDriver: true,
      }),
      Animated.timing(rise, {
        toValue: 1,
        duration: 280,
        useNativeDriver: true,
      }),
    ]).start();
  }, [reduced, fade, rise]);

  const alias = info.alias ?? charge?.patient.alias;
  const amount = info.amountMinor ?? charge?.amountMinor;
  const today = mxDay();
  const count = agenda
    ? `Van ${agenda.paid} de ${agenda.total}${agenda.day === today ? "" : ` · ${dayLabel(agenda.day)}`}`
    : null;
  const spoken = [
    "¡Ya cayó! Lo confirmó El Banco.",
    alias && amount !== undefined
      ? `${alias} pagó ${formatMoney(amount)}.`
      : null,
    agenda
      ? `Van ${agenda.paid} de ${agenda.total}. ${formatMoney(agenda.confirmedMinor)} confirmado por el banco.`
      : null,
  ]
    .filter(Boolean)
    .join(" ");

  function open() {
    paidMoments.dismiss();
    if (info.source === "event") router.push(`/cobro/${info.chargeId}`);
  }

  return (
    <Modal
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={() => paidMoments.dismiss()}
    >
      <Animated.View
        accessibilityViewIsModal
        style={[
          s.screen,
          {
            opacity: fade,
            paddingTop: insets.top + 24,
            paddingBottom: insets.bottom + 24,
          },
        ]}
      >
        <Animated.View
          style={[
            s.body,
            {
              transform: [
                {
                  translateY: rise.interpolate({
                    inputRange: [0, 1],
                    outputRange: [12, 0],
                  }),
                },
              ],
            },
          ]}
          accessible
          accessibilityRole="alert"
          accessibilityLiveRegion="assertive"
          accessibilityLabel={spoken}
        >
          <View style={s.signed}>
            <AgentAvatar
              id="banco"
              size={44}
              mood="escucha"
              palette="pagado"
              background={colors.bg}
            />
            <View>
              <Text style={s.kicker}>Lo confirmó El Banco</Text>
              <Text style={s.by}>Ya está en tu cuenta</Text>
            </View>
          </View>
          <AgentAvatar id="en-corto" mood="yacayo" size={84} />
          <Text style={s.title}>¡Ya cayó!</Text>
          <View style={s.who}>
            <Text style={s.alias} numberOfLines={2}>
              {alias ?? " "}
            </Text>
            <Text style={s.amount}>
              {amount !== undefined ? formatMoney(amount) : " "}
            </Text>
          </View>
          {agenda ? (
            <View style={s.count}>
              <Text style={s.countBig}>{count}</Text>
              <Text style={s.countSub}>
                {formatMoney(agenda.confirmedMinor)} confirmado
              </Text>
            </View>
          ) : null}
        </Animated.View>

        <View style={s.actions}>
          <Button
            label={info.source === "event" ? "Ver cobro" : "Listo"}
            onPress={open}
          />
          {info.source === "event" ? (
            <Button
              label="Cerrar"
              kind="ghost"
              onPress={() => paidMoments.dismiss()}
            />
          ) : null}
          {paidMoments.waiting() > 0 ? (
            <Text style={s.more}>
              {paidMoments.waiting() === 1
                ? "Hay otro pago más."
                : `Hay ${paidMoments.waiting()} pagos más.`}
            </Text>
          ) : null}
        </View>
      </Animated.View>
    </Modal>
  );
}

/** Escucha `payment.verified` con la app abierta y muestra el momento. */
export function YaCayo() {
  const info = usePaidMoment();
  useAppEvents(["payment.verified"], (e) => {
    if (e.type === "reset" || !("verifiedAt" in e.data)) return;
    const d = e.data;
    if (!isFresh(d.verifiedAt, Date.now())) return;
    paidMoments.show({
      chargeId: d.chargeId,
      source: "event",
      alias: d.alias,
      amountMinor: d.amountMinor,
    });
  });
  // Al cerrar sesión no queda nada pendiente.
  useEffect(() => () => paidMoments.clear(), []);
  return info ? <Moment key={info.chargeId} info={info} /> : null;
}

const s = themed(() =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: colors.bg,
      paddingHorizontal: 24,
      justifyContent: "space-between",
    },
    body: { flex: 1, justifyContent: "center", gap: 20 },
    signed: { flexDirection: "row", alignItems: "center", gap: 12 },
    by: { color: colors.ink3, fontSize: 13, marginTop: 2 },
    kicker: {
      color: colors.ink2,
      fontSize: 14,
      fontWeight: "600",
      letterSpacing: 0.6,
      textTransform: "uppercase",
    },
    title: {
      color: colors.accentText,
      fontSize: 56,
      fontWeight: "800",
      letterSpacing: -1.5,
    },
    who: { gap: 4 },
    alias: { color: colors.ink, fontSize: 26, fontWeight: "600" },
    amount: {
      color: colors.ink,
      fontSize: 48,
      fontWeight: "700",
      letterSpacing: -1,
      fontVariant: ["tabular-nums"],
    },
    count: {
      borderTopColor: colors.line,
      borderTopWidth: 1,
      paddingTop: 16,
      gap: 2,
    },
    countBig: { color: colors.ink, fontSize: 24, fontWeight: "700" },
    countSub: { color: colors.ink2, fontSize: 16 },
    actions: { gap: 8 },
    more: { color: colors.ink3, fontSize: 13, textAlign: "center" },
  }),
);
