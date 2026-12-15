// «¿Qué es En Corto?»: cuatro pantallas cortas antes de entrar con Google. Se
// puede saltar; al final, «Entrar con Google» lleva al login y lo arranca (el
// flujo de Google es el de siempre: lib/google-login.ts y state/auth.tsx).
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Animated,
  BackHandler,
  Easing,
  PanResponder,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { introBack } from "../lib/hardware-back";
import { INTRO_KEY, INTRO_SLIDES, nextSlide } from "../lib/intro";
import { localStore } from "../state/local";
import { colors, radius, themed } from "../theme/tokens";
import { Button, ui } from "../ui/kit";
import { LiveAgent } from "../ui/LiveAgent";
import { NATIVE_DRIVER, useReducedMotion } from "../ui/motion";
import { DemoBanner } from "../ui/rows";
import { Text } from "../ui/Text";

function done(enter: boolean) {
  void localStore.set(INTRO_KEY, "1");
  router.replace(
    enter ? { pathname: "/login", params: { entrar: "1" } } : "/login",
  );
}

export default function Intro() {
  const [i, setI] = useState(0);
  const reduce = useReducedMotion();
  const enter = useRef(new Animated.Value(1)).current;
  const dir = useRef(1);
  const slide = INTRO_SLIDES[i] ?? INTRO_SLIDES[0];
  const last = nextSlide(i) === null;

  // biome-ignore lint/correctness/useExhaustiveDependencies: corre al cambiar de pantalla.
  useEffect(() => {
    if (reduce) return;
    enter.setValue(0);
    Animated.timing(enter, {
      toValue: 1,
      duration: 420,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: NATIVE_DRIVER,
    }).start();
  }, [i]);

  const go = (to: number) => {
    if (to < 0 || to >= INTRO_SLIDES.length) return;
    dir.current = to > i ? 1 : -1;
    setI(to);
  };
  const goRef = useRef(go);
  goRef.current = go;
  const iRef = useRef(i);
  iRef.current = i;

  // «Atrás» del sistema: de la pantalla N a la N−1; en la primera, el sistema.
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        const d = introBack(iRef.current);
        if (d.kind !== "goto") return false;
        goRef.current(d.to);
        return true;
      });
      return () => sub.remove();
    }, []),
  );

  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) =>
        Math.abs(g.dx) > 14 && Math.abs(g.dy) < 30,
      onPanResponderRelease: (_, g) => {
        if (g.dx < -40) goRef.current(iRef.current + 1);
        else if (g.dx > 40) goRef.current(iRef.current - 1);
      },
    }),
  ).current;

  if (!slide) return null;
  const [front, ...rest] = slide.cast;
  const shift = enter.interpolate({
    inputRange: [0, 1],
    outputRange: [28 * dir.current, 0],
  });

  return (
    <SafeAreaView style={ui.page}>
      <DemoBanner />
      <View style={s.top}>
        <Text style={s.count}>
          {i + 1} de {INTRO_SLIDES.length}
        </Text>
        {last ? (
          <View style={s.skip} />
        ) : (
          <Button
            label="Saltar"
            kind="ghost"
            compact
            a11yLabel="Saltar la presentación"
            onPress={() => done(false)}
          />
        )}
      </View>

      <View style={s.body} {...pan.panHandlers}>
        <Animated.View
          style={[
            s.stage,
            { opacity: enter, transform: [{ translateX: shift }] },
          ]}
        >
          <View style={s.cast} accessibilityElementsHidden>
            {rest.slice(0, 1).map((id) => (
              <LiveAgent
                key={id}
                id={id}
                size={52}
                motion="idle"
                style={s.side}
              />
            ))}
            {front ? (
              <View style={s.spot}>
                <LiveAgent
                  key={`${slide.id}-${front}`}
                  id={front}
                  size={104}
                  motion={slide.id === "yacayo" ? "idle" : "working"}
                  mood={slide.id === "yacayo" ? "yacayo" : undefined}
                  hop={slide.id === "yacayo" ? 1 : 0}
                  palette={slide.id === "yacayo" ? "pagado" : undefined}
                  background={colors.accentSoft}
                />
              </View>
            ) : null}
            {rest.slice(1, 2).map((id) => (
              <LiveAgent
                key={id}
                id={id}
                size={52}
                motion="idle"
                style={s.side}
              />
            ))}
          </View>
          <Text style={s.title} accessibilityRole="header">
            {slide.title}
          </Text>
          <Text style={s.text}>{slide.text}</Text>
        </Animated.View>
      </View>

      <View style={s.foot}>
        <View style={s.dots} accessibilityRole="tablist">
          {INTRO_SLIDES.map((sl, n) => (
            <Pressable
              key={sl.id}
              onPress={() => go(n)}
              accessibilityRole="tab"
              accessibilityLabel={`Pantalla ${n + 1}: ${sl.title}`}
              accessibilityState={{ selected: n === i }}
              hitSlop={10}
              style={s.dotHit}
            >
              <View style={[s.dot, n === i && s.dotOn]} />
            </Pressable>
          ))}
        </View>
        {last ? (
          <Button label="Entrar con Google" onPress={() => done(true)} />
        ) : (
          <Button label="Siguiente" onPress={() => go(i + 1)} />
        )}
      </View>
    </SafeAreaView>
  );
}

const s = themed(() =>
  StyleSheet.create({
    top: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 24,
      paddingTop: 8,
      minHeight: 52,
    },
    skip: { height: 44 },
    count: {
      color: colors.ink3,
      fontSize: 14,
      fontWeight: "600",
      fontVariant: ["tabular-nums"],
    },
    body: { flex: 1, justifyContent: "center", paddingHorizontal: 24 },
    stage: { width: "100%", maxWidth: 480, alignSelf: "center", gap: 16 },
    cast: {
      flexDirection: "row",
      alignItems: "flex-end",
      justifyContent: "center",
      gap: 14,
      marginBottom: 20,
    },
    spot: {
      padding: 18,
      borderRadius: radius.pill,
      backgroundColor: colors.accentSoft,
      borderWidth: 2,
      borderColor: colors.accentText,
    },
    side: { marginBottom: 6 },
    title: {
      color: colors.ink,
      fontSize: 34,
      lineHeight: 39,
      fontWeight: "800",
      letterSpacing: -1,
    },
    text: { color: colors.ink2, fontSize: 18, lineHeight: 26 },
    foot: {
      paddingHorizontal: 24,
      paddingBottom: 24,
      gap: 18,
      width: "100%",
      maxWidth: 528,
      alignSelf: "center",
    },
    dots: { flexDirection: "row", justifyContent: "center", gap: 6 },
    dotHit: { padding: 8 },
    dot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: colors.line,
    },
    dotOn: { width: 24, backgroundColor: colors.accentText },
  }),
);
