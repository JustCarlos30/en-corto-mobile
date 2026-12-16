// Botón de micrófono del chat: dictado con el reconocimiento de voz del
// teléfono (es-MX). Abre una ventana de escucha: lo que oye va apareciendo en
// el cuadro, aguanta las pausas al hablar y, tras unos segundos de silencio
// (`SILENCE_MS`), se cierra y lo manda solo (es un mensaje al equipo: nada se
// hace sin su «sí»). Si ella toca el micrófono para parar, no se manda: se
// queda para revisar. Si el teléfono no tiene reconocimiento (o en web sin
// Web Speech), el botón no aparece.
import {
  ExpoSpeechRecognitionModule,
  useSpeechRecognitionEvent,
} from "expo-speech-recognition";
import { useEffect, useRef, useState } from "react";
import {
  Animated,
  Easing,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import {
  canListenContinuously,
  dictationProblem,
  listenWindow,
  SILENCE_MS,
  shouldAutoSend,
  withDictation,
} from "../lib/dictation";
import { colors, themed } from "../theme/tokens";
import { Icon } from "./Icon";
import { NATIVE_DRIVER, useReducedMotion } from "./motion";
import { Text } from "./Text";

function available(): boolean {
  try {
    return ExpoSpeechRecognitionModule.isRecognitionAvailable();
  } catch {
    return false;
  }
}

export function Dictate({
  text,
  onText,
  onDone,
}: {
  text: string;
  onText: (t: string) => void;
  /** Dejó de hablar: lo dictado, listo para mandar. */
  onDone?: (t: string) => void;
}) {
  const [can] = useState(available);
  const [listening, setListening] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const base = useRef("");
  // Lo último que se oyó en este dictado, y si ella lo paró a mano.
  const heardText = useRef("");
  const stopped = useRef(false);
  // La ventana de escucha: se cierra sola tras el silencio.
  const quiet = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reduce = useReducedMotion();

  function disarm() {
    if (quiet.current) clearTimeout(quiet.current);
    quiet.current = null;
  }
  /** Reinicia la cuenta de silencio; al vencer, cierra (no cuenta como «a mano»). */
  function arm(heardSomething: boolean) {
    disarm();
    quiet.current = setTimeout(() => {
      quiet.current = null;
      try {
        ExpoSpeechRecognitionModule.stop();
      } catch {
        // Ya había terminado.
      }
    }, listenWindow(heardSomething));
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: solo al desmontar.
  useEffect(() => disarm, []);
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!listening || reduce) {
      pulse.setValue(0);
      return;
    }
    const a = Animated.loop(
      Animated.timing(pulse, {
        toValue: 1,
        duration: 1200,
        easing: Easing.out(Easing.quad),
        useNativeDriver: NATIVE_DRIVER,
      }),
    );
    a.start();
    return () => a.stop();
  }, [listening, reduce, pulse]);

  useSpeechRecognitionEvent("start", () => {
    setListening(true);
    arm(false);
  });
  useSpeechRecognitionEvent("end", () => {
    disarm();
    setListening(false);
    const done = heardText.current;
    heardText.current = "";
    if (shouldAutoSend(done, stopped.current)) onDone?.(done);
  });
  useSpeechRecognitionEvent("result", (e) => {
    const heard = e.results[0]?.transcript ?? "";
    const next = withDictation(base.current, heard);
    if (heard.trim()) {
      heardText.current = next;
      // Sigue hablando: la cuenta de silencio empieza otra vez.
      arm(true);
      // Con escucha continua cada frase llega aparte: la siguiente se pega a
      // lo ya dicho.
      if (e.isFinal) base.current = next;
    }
    onText(next);
  });
  useSpeechRecognitionEvent("error", (e) => {
    disarm();
    setListening(false);
    heardText.current = "";
    setProblem(dictationProblem(e.error));
  });

  useEffect(() => {
    if (!problem) return;
    const t = setTimeout(() => setProblem(null), 6000);
    return () => clearTimeout(t);
  }, [problem]);

  if (!can) return null;

  async function toggle() {
    setProblem(null);
    if (listening) {
      stopped.current = true;
      ExpoSpeechRecognitionModule.stop();
      return;
    }
    try {
      const p = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
      if (!p.granted) {
        setProblem(dictationProblem("not-allowed"));
        return;
      }
      base.current = text;
      heardText.current = "";
      stopped.current = false;
      ExpoSpeechRecognitionModule.start({
        lang: "es-MX",
        interimResults: true,
        // No se corta en la primera pausa; la cierra el silencio (`arm`).
        continuous: canListenContinuously(Platform.OS, Platform.Version),
        addsPunctuation: true,
        // Android: que el teléfono también espere ese silencio antes de dar
        // la frase por terminada (lo respeta según el modelo).
        androidIntentOptions: {
          EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS: SILENCE_MS,
          EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS:
            SILENCE_MS,
        },
      });
    } catch {
      setProblem(dictationProblem("unknown"));
    }
  }

  return (
    <View>
      {problem ? (
        <View style={s.toast} accessibilityLiveRegion="polite">
          <Text style={s.toastText}>{problem}</Text>
        </View>
      ) : listening ? (
        <View style={s.toast} accessibilityLiveRegion="polite">
          <Text style={s.toastText}>
            Te escucho. Se manda cuando te quedes callada unos segundos.
          </Text>
        </View>
      ) : null}
      <Pressable
        onPress={toggle}
        accessibilityRole="button"
        accessibilityLabel={listening ? "Dejar de dictar" : "Dictar mensaje"}
        accessibilityHint="Lo que digas se manda tras unos segundos de silencio; toca otra vez para parar y revisarlo"
        accessibilityState={{ selected: listening }}
        style={({ pressed }) => [
          s.btn,
          listening && s.btnOn,
          pressed && s.pressed,
        ]}
      >
        {listening && !reduce ? (
          <Animated.View
            pointerEvents="none"
            style={[
              s.ring,
              {
                opacity: pulse.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0.6, 0],
                }),
                transform: [
                  {
                    scale: pulse.interpolate({
                      inputRange: [0, 1],
                      outputRange: [1, 1.5],
                    }),
                  },
                ],
              },
            ]}
          />
        ) : null}
        <Icon
          name="microfono"
          size={22}
          color={listening ? colors.accentInk : colors.ink2}
        />
      </Pressable>
    </View>
  );
}

const s = themed(() =>
  StyleSheet.create({
    btn: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.line,
    },
    btnOn: { backgroundColor: colors.accent, borderColor: colors.accent },
    pressed: { opacity: 0.7 },
    ring: {
      position: "absolute",
      width: 44,
      height: 44,
      borderRadius: 22,
      borderWidth: 2,
      borderColor: colors.accentText,
    },
    toast: {
      position: "absolute",
      right: 0,
      bottom: 52,
      width: 240,
      padding: 10,
      borderRadius: 12,
      backgroundColor: colors.surface2,
      borderWidth: 1,
      borderColor: colors.line,
    },
    toastText: { color: colors.ink, fontSize: 13, lineHeight: 18 },
  }),
);
