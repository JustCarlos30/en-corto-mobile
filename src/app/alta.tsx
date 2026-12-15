// Alta (sesión con alcance `signup`): un paso por pantalla. Nombre, consultorio,
// precio, CLABE y titular; luego «Revisa y activa». Por dentro es el flujo de
// siempre: PUT /signup/draft → POST /signup/confirm, que activa la cuenta y
// registra la CLABE en pey. La lógica y el copy viven en lib/signup-steps.ts.
// El avance se guarda en el teléfono después de cada paso, todo menos la CLABE
// completa; al volver se retoma en el primer paso que falta.
import { useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  type TextInputProps,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api } from "../api/client";
import { ApiError, call, errorMessage } from "../api/errors";
import { pesosInput } from "../lib/format";
import { validateProfileForm } from "../lib/profile";
import {
  changeLabel,
  clabeCounter,
  clabeDigits,
  clabeSupport,
  emptySignupForm,
  firstMissing,
  HOLDER_OTHER_LABEL,
  holderSelfLabel,
  NAV_COPY,
  nextScreen,
  PROGRESS_KEY,
  parseSaved,
  previousScreen,
  progress,
  REVIEW_COPY,
  resumeForm,
  reviewRows,
  type Screen,
  type SignupForm,
  STEP_COPY,
  type StepId,
  stepCount,
  stepError,
  toProfileForm,
  toSaved,
} from "../lib/signup-steps";
import { useAuth } from "../state/auth";
import { localStore } from "../state/local";
import { onboarding } from "../state/onboarding";
import { colors, radius, themed } from "../theme/tokens";
import { Icon } from "../ui/Icon";
import { Button, ErrorBox, Loading, ui } from "../ui/kit";
import { DemoBanner } from "../ui/rows";
import { Text } from "../ui/Text";

/** Entrada lenta al cambiar de paso; nada si pidió menos movimiento. */
function useStepTransition(key: string) {
  const anim = useRef(new Animated.Value(1)).current;
  const reduce = useRef(false);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((r) => {
        reduce.current = r;
      })
      .catch(() => undefined);
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: corre al cambiar de paso.
  useEffect(() => {
    if (reduce.current) return;
    anim.setValue(0);
    Animated.timing(anim, {
      toValue: 1,
      duration: 260,
      easing: Easing.out(Easing.exp),
      useNativeDriver: Platform.OS !== "web",
    }).start();
  }, [key]);
  return {
    opacity: anim.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }),
    transform: [
      {
        translateY: anim.interpolate({
          inputRange: [0, 1],
          outputRange: [12, 0],
        }),
      },
    ],
  };
}

/** Cuadro grande del paso, con foco visible. */
function BigInput({
  error,
  prefix,
  suffix,
  ...props
}: TextInputProps & { error?: boolean; prefix?: string; suffix?: string }) {
  const [focused, setFocused] = useState(false);
  return (
    <View
      style={[
        s.inputBox,
        focused && s.inputBoxFocus,
        error ? s.inputBoxError : null,
      ]}
    >
      {prefix ? (
        <Text style={s.affix} accessibilityElementsHidden>
          {prefix}
        </Text>
      ) : null}
      <TextInput
        placeholderTextColor={colors.ink3}
        autoFocus
        // Enter avanza sin soltar el foco (si hay error, se sigue escribiendo).
        submitBehavior="submit"
        blurOnSubmit={false}
        // En web el foco lo marca la caja (borde lima), no un segundo anillo.
        {...({ dataSet: { focus: "box" } } as object)}
        {...props}
        onFocus={(e) => {
          setFocused(true);
          props.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          props.onBlur?.(e);
        }}
        style={[s.input, props.style]}
      />
      {suffix ? (
        <Text style={s.affix} accessibilityElementsHidden>
          {suffix}
        </Text>
      ) : null}
    </View>
  );
}

function ExitDialog({
  visible,
  onExit,
  onStay,
}: {
  visible: boolean;
  onExit: () => void;
  onStay: () => void;
}) {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onStay}
    >
      <View style={s.scrim}>
        <View style={s.dialog} accessibilityViewIsModal>
          <Text style={s.dialogTitle} accessibilityRole="header">
            {NAV_COPY.exitTitle}
          </Text>
          <View style={s.dialogActions}>
            <Button
              label={NAV_COPY.exitConfirm}
              kind="secondary"
              onPress={onExit}
              style={s.dialogBtn}
            />
            <Button
              label={NAV_COPY.exitCancel}
              onPress={onStay}
              style={s.dialogBtn}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

export default function Alta() {
  const { refreshScope, logout } = useAuth();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [form, setForm] = useState<SignupForm>(emptySignupForm);
  const [screen, setScreen] = useState<Screen>("name");
  /** Llegó desde «Cambiar» en la revisión: al continuar, vuelve a la revisión. */
  const [fromReview, setFromReview] = useState(false);
  const [savedClabe, setSavedClabe] = useState<string | null>(null);
  const [fieldErr, setFieldErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmExit, setConfirmExit] = useState(false);
  const motion = useStepTransition(screen);

  async function load() {
    setLoading(true);
    setLoadError(null);
    try {
      const [r, raw] = await Promise.all([
        call(api.GET("/signup/draft")),
        localStore.get(PROGRESS_KEY),
      ]);
      if (r.status === "activa") {
        await refreshScope();
        return;
      }
      const saved = parseSaved(raw);
      const draft = r.draft
        ? {
            name: r.draft.name,
            clinic: r.draft.clinic,
            price: pesosInput(r.draft.priceMinor),
            holder: r.draft.holder,
          }
        : null;
      const f = resumeForm(draft, saved);
      setForm(f);
      setSavedClabe(r.draft?.clabeMasked ?? saved?.clabeMasked ?? null);
      setScreen(firstMissing(f));
    } catch (e) {
      setLoadError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: solo al abrir.
  useEffect(() => {
    void load();
  }, []);

  function persist(f: SignupForm) {
    void localStore.set(PROGRESS_KEY, JSON.stringify(toSaved(f, savedClabe)));
  }

  function go(next: Screen, back = false) {
    setFieldErr(null);
    setError(null);
    if (next === "review" || back) setFromReview(false);
    setScreen(next);
  }

  function update(patch: Partial<SignupForm>) {
    setForm((f) => ({ ...f, ...patch }));
    if (fieldErr) setFieldErr(null);
  }

  function submit(step: StepId, f: SignupForm = form) {
    const err = stepError(step, f);
    if (err) {
      setFieldErr(err);
      return;
    }
    setForm(f);
    persist(f);
    go(nextScreen(step, fromReview));
  }

  function change(step: StepId) {
    setFromReview(true);
    setFieldErr(null);
    setScreen(step);
  }

  async function activate() {
    const missing = firstMissing(form);
    if (missing !== "review") {
      change(missing);
      return;
    }
    const v = validateProfileForm(toProfileForm(form), { clabeRequired: true });
    if (!v.ok) return;
    setBusy(true);
    setError(null);
    try {
      const { clabe, ...rest } = v.values;
      await call(
        api.PUT("/signup/draft", { body: { ...rest, clabe: clabe as string } }),
      );
      const me = await call(api.POST("/signup/confirm"));
      await onboarding.offer(me.operatorId);
      await localStore.remove(PROGRESS_KEY);
      // Las sesiones `signup` ya son `operator`: rotar el par lo refleja.
      await refreshScope();
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        await refreshScope();
        return;
      }
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  const back = previousScreen(screen, fromReview);
  const step = screen === "review" ? null : screen;

  return (
    <SafeAreaView style={ui.page}>
      <DemoBanner />
      <View style={s.bar}>
        {back && !loading ? (
          <Pressable
            onPress={() => go(back, true)}
            accessibilityRole="button"
            accessibilityLabel={NAV_COPY.back}
            style={({ pressed }) => [s.iconBtn, pressed && s.pressed]}
          >
            <Icon name="chevron" size={24} style={s.backIcon} />
          </Pressable>
        ) : (
          <View style={s.iconBtn} />
        )}
        <Button
          label={NAV_COPY.exit}
          kind="ghost"
          compact
          onPress={() => setConfirmExit(true)}
          disabled={busy}
        />
      </View>
      <View
        style={s.track}
        accessibilityRole="progressbar"
        accessibilityLabel={NAV_COPY.progress}
        accessibilityValue={{ min: 0, max: 100, now: progress(screen) * 100 }}
      >
        <View style={[s.fill, { width: `${progress(screen) * 100}%` }]} />
      </View>

      <KeyboardAvoidingView
        style={ui.grow}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={s.body}
          keyboardShouldPersistTaps="handled"
        >
          {loading ? (
            <Loading />
          ) : loadError ? (
            <ErrorBox message={loadError} onRetry={load} />
          ) : (
            <Animated.View style={[s.stage, motion]}>
              {step ? <Text style={s.count}>{stepCount(step)}</Text> : null}
              <Text style={s.h1} accessibilityRole="header">
                {step ? STEP_COPY[step].title : REVIEW_COPY.title}
              </Text>

              {step === "name" ? (
                <StepText
                  key="name"
                  form={form}
                  field="name"
                  support={STEP_COPY.name.support}
                  error={fieldErr}
                  onChange={(name) => update({ name })}
                  onSubmit={() => submit("name")}
                  inputProps={{
                    autoComplete: "name",
                    autoCapitalize: "words",
                    maxLength: 60,
                  }}
                />
              ) : null}

              {step === "clinic" ? (
                <StepText
                  key="clinic"
                  form={form}
                  field="clinic"
                  error={fieldErr}
                  onChange={(clinic) => update({ clinic })}
                  onSubmit={() => submit("clinic")}
                  inputProps={{ autoCapitalize: "words", maxLength: 60 }}
                />
              ) : null}

              {step === "price" ? (
                <StepText
                  key="price"
                  form={form}
                  field="price"
                  support={STEP_COPY.price.support}
                  error={fieldErr}
                  onChange={(price) =>
                    update({ price: price.replace(/[^\d.,]/g, "") })
                  }
                  onSubmit={() => submit("price")}
                  prefix="$"
                  suffix="MXN"
                  inputProps={{ keyboardType: "decimal-pad", maxLength: 9 }}
                />
              ) : null}

              {step === "clabe" ? (
                <View style={s.field}>
                  <Text style={s.support}>{clabeSupport(savedClabe)}</Text>
                  <BigInput
                    key="clabe"
                    value={form.clabe}
                    onChangeText={(t) => update({ clabe: clabeDigits(t) })}
                    onSubmitEditing={() => submit("clabe")}
                    placeholder={STEP_COPY.clabe.placeholder}
                    keyboardType="number-pad"
                    inputMode="numeric"
                    autoComplete="off"
                    maxLength={18}
                    returnKeyType="next"
                    accessibilityLabel={STEP_COPY.clabe.title}
                    accessibilityHint={fieldErr ?? clabeCounter(form.clabe)}
                    error={!!fieldErr}
                    style={s.mono}
                  />
                  <View style={s.under}>
                    {fieldErr ? (
                      <FieldError text={fieldErr} />
                    ) : (
                      <View style={ui.grow} />
                    )}
                    <Text style={s.counter}>{clabeCounter(form.clabe)}</Text>
                  </View>
                  <Button
                    label={NAV_COPY.next}
                    onPress={() => submit("clabe")}
                  />
                </View>
              ) : null}

              {step === "holder" ? (
                <View style={s.field}>
                  <Option
                    label={holderSelfLabel(form.name)}
                    selected={!form.holderOther && fromReview}
                    onPress={() =>
                      submit("holder", {
                        ...form,
                        holderOther: false,
                        holder: "",
                      })
                    }
                  />
                  <Option
                    label={HOLDER_OTHER_LABEL}
                    selected={form.holderOther}
                    onPress={() => update({ holderOther: true })}
                  />
                  {form.holderOther ? (
                    <>
                      <BigInput
                        key="holder"
                        value={form.holder}
                        onChangeText={(holder) => update({ holder })}
                        onSubmitEditing={() => submit("holder")}
                        placeholder={STEP_COPY.holder.placeholder}
                        accessibilityLabel={STEP_COPY.holder.placeholder}
                        accessibilityHint={fieldErr ?? undefined}
                        autoCapitalize="words"
                        maxLength={80}
                        returnKeyType="next"
                        error={!!fieldErr}
                        style={s.inputSmall}
                      />
                      {fieldErr ? <FieldError text={fieldErr} /> : null}
                      <Button
                        label={NAV_COPY.next}
                        onPress={() => submit("holder")}
                      />
                    </>
                  ) : null}
                </View>
              ) : null}

              {screen === "review" ? (
                <View style={s.field}>
                  <View style={s.rows}>
                    {reviewRows(form, savedClabe).map((r, i) => (
                      <View
                        key={r.step}
                        style={[s.reviewRow, i > 0 && s.reviewSep]}
                      >
                        <View style={ui.grow}>
                          <Text style={s.rowLabel}>{r.label}</Text>
                          <Text style={s.rowValue}>{r.value}</Text>
                        </View>
                        <Button
                          label={REVIEW_COPY.change}
                          kind="ghost"
                          compact
                          a11yLabel={changeLabel(r.label)}
                          onPress={() => change(r.step)}
                          disabled={busy}
                        />
                      </View>
                    ))}
                  </View>
                  {error ? (
                    <ErrorBox message={error} onRetry={activate} />
                  ) : null}
                  <Button
                    label={REVIEW_COPY.submit}
                    onPress={activate}
                    busy={busy}
                  />
                  <Text style={s.fine}>{REVIEW_COPY.note}</Text>
                </View>
              ) : null}
            </Animated.View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      <ExitDialog
        visible={confirmExit}
        onStay={() => setConfirmExit(false)}
        onExit={() => {
          setConfirmExit(false);
          persist(form);
          void logout();
        }}
      />
    </SafeAreaView>
  );
}

function FieldError({ text }: { text: string }) {
  return (
    <Text
      style={s.error}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
    >
      {text}
    </Text>
  );
}

function StepText({
  form,
  field,
  support,
  error,
  onChange,
  onSubmit,
  prefix,
  suffix,
  inputProps,
}: {
  form: SignupForm;
  field: "name" | "clinic" | "price";
  support?: string;
  error: string | null;
  onChange: (v: string) => void;
  onSubmit: () => void;
  prefix?: string;
  suffix?: string;
  inputProps?: TextInputProps;
}) {
  return (
    <View style={s.field}>
      {support ? <Text style={s.support}>{support}</Text> : null}
      <BigInput
        value={form[field]}
        onChangeText={onChange}
        onSubmitEditing={onSubmit}
        placeholder={STEP_COPY[field].placeholder}
        accessibilityLabel={STEP_COPY[field].title}
        accessibilityHint={error ?? undefined}
        returnKeyType="next"
        prefix={prefix}
        suffix={suffix}
        error={!!error}
        {...inputProps}
      />
      {error ? <FieldError text={error} /> : null}
      <Button label={NAV_COPY.next} onPress={onSubmit} />
    </View>
  );
}

function Option({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={label}
      style={({ pressed }) => [
        s.option,
        selected && s.optionOn,
        pressed && s.pressed,
      ]}
    >
      <View style={[s.radio, selected && s.radioOn]}>
        {selected ? <View style={s.radioDot} /> : null}
      </View>
      <Text style={s.optionText}>{label}</Text>
    </Pressable>
  );
}

const s = themed(() =>
  StyleSheet.create({
    bar: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 8,
      paddingTop: 4,
    },
    iconBtn: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: "center",
      justifyContent: "center",
    },
    backIcon: { transform: [{ rotate: "180deg" }] },
    pressed: { opacity: 0.7 },
    track: {
      height: 3,
      marginHorizontal: 24,
      marginTop: 4,
      borderRadius: 2,
      backgroundColor: colors.line,
      overflow: "hidden",
    },
    fill: { height: 3, backgroundColor: colors.accentText },
    body: {
      flexGrow: 1,
      paddingHorizontal: 24,
      paddingTop: 32,
      paddingBottom: 40,
      width: "100%",
      maxWidth: 520,
      alignSelf: "center",
    },
    stage: { gap: 12 },
    count: {
      color: colors.ink3,
      fontSize: 14,
      fontWeight: "600",
      fontVariant: ["tabular-nums"],
    },
    h1: {
      color: colors.ink,
      fontSize: 32,
      lineHeight: 38,
      fontWeight: "700",
      letterSpacing: -0.6,
      marginBottom: 4,
    },
    support: { color: colors.ink2, fontSize: 16, lineHeight: 23 },
    field: { gap: 14, marginTop: 8 },
    inputBox: {
      flexDirection: "row",
      alignItems: "center",
      minHeight: 64,
      borderRadius: 14,
      borderWidth: 2,
      borderColor: colors.line,
      backgroundColor: colors.surface,
      paddingHorizontal: 16,
      gap: 8,
    },
    inputBoxFocus: { borderColor: colors.accentText },
    inputBoxError: { borderColor: colors.danger },
    input: {
      flex: 1,
      minWidth: 0,
      fontFamily: "HankenGrotesk_500Medium",
      fontSize: 24,
      color: colors.ink,
      paddingVertical: 14,
    },
    inputSmall: { fontSize: 19 },
    mono: { fontVariant: ["tabular-nums"], letterSpacing: 0.5 },
    affix: { color: colors.ink2, fontSize: 20, fontWeight: "600" },
    under: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 12,
      marginTop: -4,
    },
    counter: {
      color: colors.ink3,
      fontSize: 14,
      fontVariant: ["tabular-nums"],
    },
    error: {
      flex: 1,
      color: colors.danger,
      fontSize: 15,
      lineHeight: 21,
      marginTop: -4,
    },
    option: {
      flexDirection: "row",
      alignItems: "center",
      gap: 14,
      minHeight: 64,
      paddingHorizontal: 18,
      paddingVertical: 14,
      borderRadius: 14,
      borderWidth: 2,
      borderColor: colors.line,
      backgroundColor: colors.surface,
    },
    optionOn: { borderColor: colors.accentText },
    optionText: {
      flex: 1,
      color: colors.ink,
      fontSize: 18,
      fontWeight: "600",
    },
    radio: {
      width: 22,
      height: 22,
      borderRadius: 11,
      borderWidth: 2,
      borderColor: colors.ink3,
      alignItems: "center",
      justifyContent: "center",
    },
    radioOn: { borderColor: colors.accentText },
    radioDot: {
      width: 10,
      height: 10,
      borderRadius: 5,
      backgroundColor: colors.accentText,
    },
    rows: {
      borderRadius: radius.surface,
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: colors.surface,
      paddingLeft: 16,
      paddingRight: 4,
    },
    reviewRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingVertical: 10,
    },
    reviewSep: { borderTopWidth: 1, borderTopColor: colors.line },
    rowLabel: { color: colors.ink3, fontSize: 13 },
    rowValue: {
      color: colors.ink,
      fontSize: 17,
      fontWeight: "600",
      fontVariant: ["tabular-nums"],
    },
    fine: { color: colors.ink3, fontSize: 13, textAlign: "center" },
    scrim: {
      flex: 1,
      backgroundColor: "rgba(0,0,0,0.55)",
      justifyContent: "center",
      padding: 24,
    },
    dialog: {
      width: "100%",
      maxWidth: 420,
      alignSelf: "center",
      backgroundColor: colors.bg,
      borderRadius: radius.surface,
      borderWidth: 1,
      borderColor: colors.line,
      padding: 20,
      gap: 18,
    },
    dialogTitle: {
      color: colors.ink,
      fontSize: 19,
      lineHeight: 25,
      fontWeight: "700",
    },
    dialogActions: { flexDirection: "row", gap: 10 },
    dialogBtn: { flex: 1 },
  }),
);
