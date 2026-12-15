// Alta (sesión con alcance `signup`) como plática: En Corto se presenta, explica
// qué hace y pide los datos uno por uno; El Banco pide la CLABE. Por dentro es
// el mismo flujo de antes: borrador (PUT /signup/draft) → resumen → confirmar
// (POST /signup/confirm), que activa la cuenta y registra la CLABE en pey. La
// validación es la de lib/profile.ts, campo por campo (lib/onboarding-chat.ts).
import { useEffect, useRef, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api } from "../api/client";
import { ApiError, call, errorMessage } from "../api/errors";
import type { SignupDraft } from "../api/types";
import { formatMoney, pesosInput } from "../lib/format";
import {
  type ChatStep,
  fieldError,
  firstMissing,
  nextStep,
  type OnboardingContext,
  STEP_SPECS,
  transcript,
} from "../lib/onboarding-chat";
import {
  emptyProfileForm,
  type ProfileForm,
  validateProfileForm,
} from "../lib/profile";
import { useAuth } from "../state/auth";
import { onboarding } from "../state/onboarding";
import { colors, radius, themed } from "../theme/tokens";
import { BotLine, MyLine, TeamCard } from "../ui/ChatLines";
import { Icon } from "../ui/Icon";
import { Button, Card, ErrorBox, KV, Loading, ui } from "../ui/kit";
import { DemoBanner } from "../ui/rows";
import { Text } from "../ui/Text";

export default function Alta() {
  const { refreshScope, logout } = useAuth();
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState<ProfileForm>(emptyProfileForm);
  const [ctx, setCtx] = useState<OnboardingContext>({});
  const [step, setStep] = useState<ChatStep>("name");
  const [input, setInput] = useState("");
  const [fieldErr, setFieldErr] = useState<string | null>(null);
  const [draft, setDraft] = useState<SignupDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scroll = useRef<ScrollViewInstance>(null);

  useEffect(() => {
    call(api.GET("/signup/draft"))
      .then(async (r) => {
        if (r.status === "activa") {
          await refreshScope();
          return;
        }
        if (r.draft) {
          // Un borrador anterior: se retoma la plática donde falta (la CLABE
          // siempre se vuelve a escribir).
          const f: ProfileForm = {
            name: r.draft.name,
            clinic: r.draft.clinic,
            specialty: r.draft.specialty ?? "",
            price: pesosInput(r.draft.priceMinor),
            deposit: r.draft.depositMinor
              ? pesosInput(r.draft.depositMinor)
              : "",
            clabe: "",
            holder: r.draft.holder,
          };
          setForm(f);
          setCtx({ savedClabe: r.draft.clabeMasked });
          setStep(firstMissing(f));
        }
      })
      .catch((e) => setError(errorMessage(e)))
      .finally(() => setLoading(false));
  }, [refreshScope]);

  // Al llegar a un paso, el cuadro trae lo que ya había (para corregir).
  // biome-ignore lint/correctness/useExhaustiveDependencies: solo al cambiar de paso.
  useEffect(() => {
    if (step !== "summary") setInput(form[step]);
    setFieldErr(null);
  }, [step]);

  async function save(f: ProfileForm) {
    const v = validateProfileForm(f, { clabeRequired: true });
    if (!v.ok) {
      // No debería pasar (cada campo ya se revisó): se regresa al primero mal.
      setStep(Object.keys(v.errors)[0] as keyof ProfileForm);
      return;
    }
    setBusy(true);
    setError(null);
    setDraft(null);
    try {
      const { clabe, ...rest } = v.values;
      const r = await call(
        api.PUT("/signup/draft", { body: { ...rest, clabe: clabe as string } }),
      );
      setDraft(r.draft);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        await refreshScope();
        return;
      }
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  function answer(value: string) {
    if (step === "summary") return;
    const err = fieldError(step, value);
    if (err) {
      setFieldErr(err);
      return;
    }
    const f = {
      ...form,
      [step]: step === "clabe" ? value.replace(/\D/g, "") : value.trim(),
    };
    setForm(f);
    setError(null);
    const next = nextStep(step);
    setStep(next);
    if (next === "summary") void save(f);
  }

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      await call(api.POST("/signup/confirm"));
      onboarding.offer();
      // Las sesiones `signup` ya son `operator`: rotar el par lo refleja.
      await refreshScope();
    } catch (e) {
      onboarding.finish();
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  const lines = transcript(step, form, ctx);
  const spec = step === "summary" ? null : STEP_SPECS[step];

  return (
    <SafeAreaView style={ui.page}>
      <DemoBanner />
      <View style={s.head}>
        <Text style={s.headTitle} accessibilityRole="header">
          Tu alta en En Corto
        </Text>
        <Button
          label="Usar otro número"
          kind="ghost"
          compact
          onPress={logout}
        />
      </View>
      <KeyboardAvoidingView
        style={ui.grow}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          ref={scroll}
          contentContainerStyle={s.list}
          keyboardShouldPersistTaps="handled"
          onContentSizeChange={() =>
            scroll.current?.scrollToEnd({ animated: true })
          }
        >
          {loading ? (
            <Loading />
          ) : (
            <>
              {lines.map((m, i) => {
                if (m.from === "tu")
                  return <MyLine key={m.key} text={m.text} />;
                const prev = lines[i - 1];
                return (
                  <BotLine
                    key={m.key}
                    from={m.from}
                    text={m.text}
                    showAvatar={!prev || prev.from !== m.from}
                  >
                    {m.card === "team" ? <TeamCard /> : null}
                  </BotLine>
                );
              })}
              {fieldErr && spec ? (
                <BotLine from={spec.agent} showAvatar={false}>
                  <View style={s.errBubble} accessibilityRole="alert">
                    <Text style={s.errText}>{fieldErr}</Text>
                  </View>
                </BotLine>
              ) : null}
              {step === "summary" ? (
                <BotLine from="en-corto" showAvatar={false}>
                  {busy && !draft ? (
                    <Loading label="Guardando…" />
                  ) : draft ? (
                    <Card style={s.summary}>
                      <KV k="Nombre" v={draft.name} />
                      <KV k="Consultorio" v={draft.clinic} />
                      {draft.specialty ? (
                        <KV k="Especialidad" v={draft.specialty} />
                      ) : null}
                      <KV k="Precio" v={formatMoney(draft.priceMinor)} />
                      <KV
                        k="Anticipo"
                        v={
                          draft.depositMinor
                            ? formatMoney(draft.depositMinor)
                            : "Sin anticipo"
                        }
                      />
                      <KV k="CLABE" v={draft.clabeMasked} />
                      <KV k="Titular" v={draft.holder} />
                      {error ? <ErrorBox message={error} /> : null}
                      <View style={s.actions}>
                        <Button
                          label="Confirmar alta"
                          onPress={confirm}
                          busy={busy}
                        />
                        <Button
                          label="Corregir"
                          kind="secondary"
                          onPress={() => setStep("name")}
                          disabled={busy}
                        />
                      </View>
                    </Card>
                  ) : error ? (
                    <ErrorBox message={error} onRetry={() => void save(form)} />
                  ) : null}
                </BotLine>
              ) : null}
              {error && step !== "summary" ? (
                <ErrorBox message={error} />
              ) : null}
            </>
          )}
        </ScrollView>
        {spec && !loading ? (
          <View style={s.composerWrap}>
            {spec.optional ? (
              <Pressable
                onPress={() => answer("")}
                accessibilityRole="button"
                accessibilityLabel={spec.optional.skipLabel}
                style={s.skip}
              >
                <Text style={s.skipText}>{spec.optional.skipLabel}</Text>
              </Pressable>
            ) : null}
            <View style={s.composer}>
              <TextInput
                key={step}
                value={input}
                onChangeText={(t) => {
                  setInput(step === "clabe" ? t.replace(/[^\d\s-]/g, "") : t);
                  if (fieldErr) setFieldErr(null);
                }}
                onSubmitEditing={() => answer(input)}
                placeholder={spec.placeholder}
                placeholderTextColor={colors.ink3}
                keyboardType={spec.keyboard ?? "default"}
                maxLength={spec.maxLength}
                autoComplete={spec.autoComplete}
                autoFocus
                returnKeyType="send"
                style={[s.input, fieldErr ? s.inputErr : null]}
                accessibilityLabel={`Tu respuesta: ${spec.placeholder}`}
                accessibilityHint={fieldErr ?? undefined}
              />
              <Pressable
                onPress={() => answer(input)}
                disabled={!input.trim()}
                accessibilityRole="button"
                accessibilityLabel="Enviar respuesta"
                accessibilityState={{ disabled: !input.trim() }}
                style={[s.send, !input.trim() && s.sendOff]}
              >
                <Icon name="enviar" size={22} color={colors.accentInk} />
              </Pressable>
            </View>
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const s = themed(() =>
  StyleSheet.create({
    head: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingLeft: 20,
      paddingRight: 8,
      paddingVertical: 6,
      borderBottomWidth: 1,
      borderBottomColor: colors.line,
    },
    headTitle: { color: colors.ink, fontSize: 17, fontWeight: "700" },
    list: { padding: 16, gap: 12, paddingBottom: 24 },
    summary: { alignSelf: "stretch", gap: 2 },
    actions: { gap: 10, marginTop: 12 },
    errBubble: {
      borderColor: colors.danger,
      borderWidth: 1,
      borderRadius: radius.bubble,
      paddingHorizontal: 12,
      paddingVertical: 9,
    },
    errText: { color: colors.danger, fontSize: 15, lineHeight: 21 },
    composerWrap: {
      borderTopWidth: 1,
      borderTopColor: colors.line,
      paddingTop: 8,
      gap: 8,
    },
    skip: {
      alignSelf: "flex-start",
      marginLeft: 12,
      minHeight: 44,
      justifyContent: "center",
      paddingHorizontal: 14,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: colors.ink3,
    },
    skipText: { color: colors.ink, fontSize: 14, fontWeight: "600" },
    composer: {
      flexDirection: "row",
      gap: 8,
      paddingHorizontal: 12,
      paddingBottom: 12,
      alignItems: "flex-end",
    },
    input: {
      fontFamily: "HankenGrotesk_400Regular",
      flex: 1,
      minHeight: 48,
      borderRadius: 24,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.line,
      color: colors.ink,
      fontSize: 17,
      paddingHorizontal: 18,
    },
    inputErr: { borderColor: colors.danger },
    send: {
      width: 48,
      height: 48,
      borderRadius: 24,
      backgroundColor: colors.accent,
      alignItems: "center",
      justifyContent: "center",
    },
    sendOff: { opacity: 0.45 },
  }),
);
