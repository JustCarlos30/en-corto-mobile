// «El alma de tu equipo»: cómo redacta y propone el equipo de la profesional.
// Cambia el estilo de lo que se redacta; NO cambia lo que ella aprueba, los
// mensajes fijos de WhatsApp (recordatorio y cobro) ni cómo se confirma un pago.
import { useEffect, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { api } from "../api/client";
import { call, errorMessage } from "../api/errors";
import { isSoulUnavailable, SOUL_LIMITS, type SoulInput } from "../api/soul";
import { useApi } from "../hooks/useApi";
import {
  previewMessage,
  type SoulErrors,
  soulChanged,
  soulToForm,
  TREATMENTS,
  VOICES,
  validateSoul,
  voiceHint,
} from "../lib/soul";
import { colors, radius, themed } from "../theme/tokens";
import {
  Button,
  Card,
  Empty,
  ErrorBox,
  Field,
  Loading,
  Section,
  Segmented,
  Title,
  ui,
} from "../ui/kit";
import { Text } from "../ui/Text";

type Save = "idle" | "saving" | "saved" | "error";

export default function Alma() {
  const soul = useApi(async () => {
    try {
      return { soul: await call(api.GET("/soul")), missing: false };
    } catch (e) {
      if (isSoulUnavailable(e)) return { soul: undefined, missing: true };
      throw e;
    }
  }, []);
  const [form, setForm] = useState<SoulInput>(soulToForm(undefined));
  const [errors, setErrors] = useState<SoulErrors>({});
  const [save, setSave] = useState<Save>("idle");
  const [saveError, setSaveError] = useState<string | null>(null);

  const saved = soul.data?.soul;
  useEffect(() => {
    if (saved) setForm(soulToForm(saved));
  }, [saved]);

  const edit = (patch: Partial<SoulInput>) => {
    setForm((f) => ({ ...f, ...patch }));
    setErrors({});
    if (save !== "saving") setSave("idle");
  };

  async function submit() {
    const v = validateSoul(form);
    if (!v.ok) {
      setErrors(v.errors);
      return;
    }
    setSave("saving");
    setSaveError(null);
    try {
      const updated = await call(api.PUT("/soul", { body: v.value }));
      soul.setData(() => ({ soul: updated, missing: false }));
      setForm(soulToForm(updated));
      setSave("saved");
    } catch (e) {
      setSaveError(
        isSoulUnavailable(e)
          ? "Esto todavía no está disponible en el servidor. Intenta más tarde."
          : errorMessage(e),
      );
      setSave("error");
    }
  }

  if (soul.loading)
    return (
      <View style={ui.page}>
        <Loading />
      </View>
    );
  if (soul.data?.missing)
    return (
      <View style={[ui.page, ui.pad, { paddingTop: 20 }]}>
        <Empty
          title="El alma de tu equipo aún no está disponible."
          text="Todavía no llega al servidor. No hiciste nada mal: vuelve a intentarlo en unos días."
        >
          <Button
            label="Reintentar"
            kind="secondary"
            compact
            onPress={() => soul.reload()}
          />
        </Empty>
      </View>
    );
  if (!saved)
    return (
      <View style={[ui.page, ui.pad, { paddingTop: 20 }]}>
        <ErrorBox
          message={soul.error ?? "No se pudo cargar."}
          onRetry={() => soul.reload()}
        />
      </View>
    );

  const dirty = soulChanged(form, saved);
  const label =
    save === "saving"
      ? "Guardando…"
      : save === "saved" && !dirty
        ? "Guardado"
        : "Guardar";

  return (
    <KeyboardAvoidingView
      style={ui.page}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        contentContainerStyle={ui.pad}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        <Title sub="Aquí defines cómo trabaja y cómo habla tu equipo. Lo que redacta sale con este estilo.">
          El alma de tu equipo
        </Title>

        <Section title="Voz">
          <View style={ui.gapS}>
            {VOICES.map((o) => {
              const on = form.voice === o.value;
              return (
                <Pressable
                  key={o.value}
                  onPress={() => edit({ voice: o.value })}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`${o.label}. Sonaría así: ${voiceHint(o.value, form.treatment)}`}
                  style={[s.voice, on && s.voiceOn]}
                >
                  <Text style={[ui.strong, on && s.voiceTitleOn]}>
                    {o.label}
                  </Text>
                  <Text style={ui.ink2}>
                    {voiceHint(o.value, form.treatment)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Section>

        <Section title="Trato al paciente">
          <Segmented
            label="Trato al paciente"
            options={TREATMENTS}
            value={form.treatment}
            onChange={(treatment) => edit({ treatment })}
          />
        </Section>

        <Section title="Vista previa">
          <Card style={ui.gapS}>
            <Text style={s.tag}>Ejemplo</Text>
            <Text style={ui.ink}>
              {previewMessage(form.voice, form.treatment)}
            </Text>
            <Text style={ui.ink3}>
              Así podría sonar un mensaje a un paciente. Ana y la cita son
              inventadas.
            </Text>
          </Card>
        </Section>

        <View style={s.fields}>
          <Field
            label="Presentación del consultorio"
            value={form.introduction}
            onChangeText={(introduction) => edit({ introduction })}
            multiline
            placeholder="Soy Mariana, nutrióloga. Aquí te acompaño con tu plan."
            error={errors.introduction}
            style={s.area}
          />
          <Counter
            n={form.introduction.length}
            max={SOUL_LIMITS.introduction}
          />
          <Field
            label="Reglas de trabajo"
            help="Una por línea."
            value={form.rules}
            onChangeText={(rules) => edit({ rules })}
            multiline
            placeholder={
              "No agendo domingos\nPido anticipo de $200\nRecuerda un día antes a las 8 pm"
            }
            error={errors.rules}
            style={[s.area, s.areaTall]}
          />
          <Counter n={form.rules.length} max={SOUL_LIMITS.rules} />
        </View>

        <Card style={ui.gapS}>
          <Text style={ui.strong}>Lo que el alma no cambia</Text>
          <Text style={ui.ink2}>
            Cambia cómo redacta y propone tu equipo. Sigues aprobando todo. Los
            mensajes fijos de WhatsApp (recordatorio y cobro) no cambian, ni
            cómo se confirma un pago.
          </Text>
        </Card>

        {save === "error" && saveError ? (
          <View style={s.gap}>
            <ErrorBox message={saveError} />
          </View>
        ) : null}
        <View style={s.actions}>
          <Button
            label={label}
            onPress={submit}
            busy={save === "saving"}
            disabled={!dirty}
          />
          <Text
            style={[s.status, save === "saved" && !dirty && s.statusOk]}
            accessibilityLiveRegion="polite"
          >
            {save === "saved" && !dirty
              ? "Tu equipo ya habla así."
              : dirty
                ? "Tienes cambios sin guardar."
                : saved.updatedAt
                  ? "Sin cambios."
                  : "Aún no la guardas: tu equipo usa estos valores por omisión."}
          </Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Counter({ n, max }: { n: number; max: number }) {
  return (
    <Text style={[s.counter, n > max && s.counterOver]}>
      {n}/{max}
    </Text>
  );
}

const s = themed(() =>
  StyleSheet.create({
    voice: {
      backgroundColor: colors.surface,
      borderColor: colors.line,
      borderWidth: 1,
      borderRadius: radius.surface,
      padding: 14,
      gap: 2,
      minHeight: 64,
      justifyContent: "center",
    },
    voiceOn: { borderColor: colors.accent, borderWidth: 2, padding: 13 },
    voiceTitleOn: { color: colors.accentText },
    tag: {
      color: colors.accentInk,
      backgroundColor: colors.accent,
      alignSelf: "flex-start",
      borderRadius: radius.pill,
      paddingHorizontal: 10,
      paddingVertical: 2,
      fontSize: 12,
      fontWeight: "700",
      letterSpacing: 0.5,
      textTransform: "uppercase",
      overflow: "hidden",
    },
    fields: { marginTop: 24 },
    area: { minHeight: 96, paddingTop: 12, textAlignVertical: "top" },
    areaTall: { minHeight: 140 },
    counter: {
      color: colors.ink3,
      fontSize: 13,
      textAlign: "right",
      marginTop: -8,
      marginBottom: 16,
    },
    counterOver: { color: colors.danger },
    gap: { marginTop: 16 },
    actions: { marginTop: 20, gap: 10 },
    status: { color: colors.ink3, fontSize: 13, textAlign: "center" },
    statusOk: { color: colors.accentText },
  }),
);
