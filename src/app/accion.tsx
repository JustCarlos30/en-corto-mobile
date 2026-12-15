// Acciones rápidas sin escribirle una frase al asistente. Cada una arma un
// plan con POST /plans (pasos de texto en el mismo formato que los del
// asistente) y la tarjeta para aprobarlo queda aquí mismo. No se hace nada
// hasta que ella toca «Aprobar».
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { api } from "../api/client";
import { call, errorMessage } from "../api/errors";
import type { Plan } from "../api/types";
import { useApi } from "../hooks/useApi";
import { dayLabel, dayTitle, shiftDay } from "../lib/agenda";
import { mxDay, pesosInput } from "../lib/format";
import {
  ATTENDANCE_OPTIONS,
  type AttendanceValue,
  attendanceStep,
  type ChargeForm,
  chargeStep,
  mxIso,
  type RemindOption,
  remindOptions,
  remindStep,
} from "../lib/quick-actions";
import { colors } from "../theme/tokens";
import { Button, Card, ErrorBox, Field, Segmented, Title, ui } from "../ui/kit";
import { PlanCard, PlanSummary } from "../ui/PlanCard";

type Kind = "cobrar" | "recordar" | "asistencia";

const TITLE: Record<Kind, string> = {
  cobrar: "Nueva cita y cobro",
  recordar: "Mandar recordatorio",
  asistencia: "Marcar asistencia",
};

/** Hora redonda siguiente en México, como sugerencia. */
function nextHour(now = Date.now()): string {
  const h = (Number(mxIso(now).slice(11, 13)) + 1) % 24;
  return `${String(h).padStart(2, "0")}:00`;
}

function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

function CobrarForm({
  initial,
  onStep,
  busy,
}: {
  initial: Partial<ChargeForm>;
  onStep: (step: string) => void;
  busy: boolean;
}) {
  const today = mxDay();
  const [alias, setAlias] = useState(initial.alias ?? "");
  const [amount, setAmount] = useState(initial.amount ?? "");
  const [day, setDay] = useState(initial.day ?? today);
  const [time, setTime] = useState(initial.time ?? nextHour());
  const [concept, setConcept] = useState(initial.concept ?? "Consulta");
  const [errors, setErrors] = useState<
    Partial<Record<keyof ChargeForm, string>>
  >({});

  // El monto sale del perfil (el precio de su consulta) si no se trae uno.
  const me = useApi(() => call(api.GET("/me")), []);
  const price = me.data?.profile?.priceMinor;
  useEffect(() => {
    if (price && !initial.amount) setAmount((a) => a || pesosInput(price));
  }, [price, initial.amount]);

  // Sugerencias de pacientes mientras escribe el nombre.
  const q = useDebounced(alias.trim());
  const found = useApi(
    () =>
      q.length >= 2
        ? call(api.GET("/patients", { params: { query: { q, limit: 5 } } }))
        : Promise.resolve({ items: [], nextCursor: null }),
    [q],
  );
  const suggestions = (found.data?.items ?? []).filter(
    (p) => p.alias.toLowerCase() !== alias.trim().toLowerCase(),
  );

  function submit() {
    const r = chargeStep({ alias, amount, day, time, concept });
    if (!r.ok) {
      setErrors(r.errors);
      return;
    }
    setErrors({});
    onStep(r.step);
  }

  return (
    <View>
      <Field
        label="Paciente"
        value={alias}
        onChangeText={setAlias}
        autoCapitalize="words"
        placeholder="Nombre como lo tienes en Pacientes"
        error={errors.alias}
      />
      {suggestions.length > 0 ? (
        <View style={s.chips} accessibilityLabel="Pacientes que coinciden">
          {suggestions.map((p) => (
            <Pressable
              key={p.id}
              onPress={() => setAlias(p.alias)}
              accessibilityRole="button"
              accessibilityLabel={`Elegir a ${p.alias}`}
              style={s.chip}
            >
              <Text style={s.chipText}>{p.alias}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <Field
        label="Monto en pesos"
        value={amount}
        onChangeText={setAmount}
        keyboardType="decimal-pad"
        placeholder="650"
        error={errors.amount}
      />
      <Text style={s.label}>Día</Text>
      <View style={s.dayRow}>
        <Button
          label="‹"
          kind="secondary"
          compact
          hint="Día anterior"
          onPress={() => setDay((d) => shiftDay(d, -1))}
        />
        <Text style={s.dayText} accessibilityLiveRegion="polite">
          {dayTitle(day, today)} · {dayLabel(day)}
        </Text>
        <Button
          label="›"
          kind="secondary"
          compact
          hint="Día siguiente"
          onPress={() => setDay((d) => shiftDay(d, 1))}
        />
      </View>
      <Field
        label="Hora"
        value={time}
        onChangeText={setTime}
        keyboardType="numbers-and-punctuation"
        placeholder="10:30"
        help="Hora de México, de 00:00 a 23:59."
        error={errors.time}
      />
      <Field
        label="Concepto"
        value={concept}
        onChangeText={setConcept}
        maxLength={40}
        error={errors.concept}
      />
      <Text style={ui.ink3}>
        Te armo el plan y tú lo apruebas. No se manda nada antes.
      </Text>
      <View style={s.submit}>
        <Button
          label="Preparar cobro"
          onPress={submit}
          busy={busy}
          disabled={busy}
        />
      </View>
    </View>
  );
}

function RecordarForm({
  chargeId,
  onStep,
  busy,
}: {
  chargeId: string;
  onStep: (step: string) => void;
  busy: boolean;
}) {
  const [options] = useState<RemindOption[]>(() => remindOptions(Date.now()));
  const [id, setId] = useState<RemindOption["id"]>(options[0]?.id ?? "1h");
  const chosen = options.find((o) => o.id === id) ?? options[0];
  return (
    <View style={ui.gapM}>
      <Text style={ui.ink2}>¿Cuándo le escribo?</Text>
      <Segmented
        label="Cuándo mandar el recordatorio"
        options={options.map((o) => ({ value: o.id, label: o.label }))}
        value={id}
        onChange={setId}
      />
      <Text style={ui.ink3}>
        Le recuerdo su pago por su canal de siempre. Tú lo apruebas antes.
      </Text>
      <Button
        label="Preparar recordatorio"
        busy={busy}
        disabled={busy || !chosen}
        onPress={() => chosen && onStep(remindStep(chargeId, chosen.at))}
      />
    </View>
  );
}

function AsistenciaForm({
  chargeId,
  onStep,
  busy,
}: {
  chargeId: string;
  onStep: (step: string) => void;
  busy: boolean;
}) {
  const [value, setValue] = useState<AttendanceValue>("attended");
  return (
    <View style={ui.gapM}>
      <Text style={ui.ink2}>¿Qué pasó con la cita?</Text>
      <Segmented
        label="Asistencia"
        options={ATTENDANCE_OPTIONS}
        value={value}
        onChange={setValue}
      />
      <Button
        label="Preparar"
        busy={busy}
        disabled={busy}
        onPress={() => onStep(attendanceStep(chargeId, value))}
      />
    </View>
  );
}

export default function Accion() {
  const p = useLocalSearchParams<{
    kind?: string;
    chargeId?: string;
    alias?: string;
    amountMinor?: string;
    concept?: string;
    day?: string;
  }>();
  const kind: Kind =
    p.kind === "recordar" || p.kind === "asistencia" ? p.kind : "cobrar";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [result, setResult] = useState<Plan | "rejected" | null>(null);

  async function propose(step: string) {
    setBusy(true);
    setError(null);
    try {
      setPlan(await call(api.POST("/plans", { body: { steps: [step] } })));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const minor = Number(p.amountMinor);
  const subject = p.alias ? ` de ${p.alias}` : "";

  return (
    <ScrollView
      style={ui.page}
      contentContainerStyle={ui.pad}
      keyboardShouldPersistTaps="handled"
    >
      <Stack.Screen options={{ title: TITLE[kind] }} />
      <Title
        sub={
          kind === "cobrar" ? "Sin escribirle al asistente." : `Cita${subject}`
        }
      >
        {TITLE[kind]}
      </Title>

      {plan ? (
        <View>
          {result === null ? (
            <PlanCard
              plan={plan}
              onSettled={(done) => setResult(done ?? "rejected")}
            />
          ) : result === "rejected" ? (
            <Card>
              <Text style={ui.strong}>Plan rechazado. No se hizo nada.</Text>
            </Card>
          ) : (
            <PlanSummary plan={result} />
          )}
          {result !== null ? (
            <Button label="Listo" onPress={() => router.back()} />
          ) : null}
        </View>
      ) : (
        <View>
          {error ? (
            <View style={s.error}>
              <ErrorBox message={error} />
            </View>
          ) : null}
          {kind === "cobrar" ? (
            <CobrarForm
              initial={{
                ...(p.alias ? { alias: p.alias } : {}),
                ...(minor > 0 ? { amount: pesosInput(minor) } : {}),
                ...(p.concept ? { concept: p.concept } : {}),
                ...(p.day ? { day: p.day } : {}),
              }}
              onStep={propose}
              busy={busy}
            />
          ) : kind === "recordar" && p.chargeId ? (
            <RecordarForm chargeId={p.chargeId} onStep={propose} busy={busy} />
          ) : kind === "asistencia" && p.chargeId ? (
            <AsistenciaForm
              chargeId={p.chargeId}
              onStep={propose}
              busy={busy}
            />
          ) : (
            <ErrorBox message="Falta la cita. Vuelve y elige una." />
          )}
        </View>
      )}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  error: { marginBottom: 12 },
  label: {
    color: colors.ink2,
    fontSize: 14,
    fontWeight: "600",
    marginBottom: 6,
  },
  dayRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    marginBottom: 14,
  },
  dayText: { color: colors.ink, fontSize: 16, flex: 1, textAlign: "center" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 14 },
  chip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.ink3,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  chipText: { color: colors.ink, fontSize: 14, fontWeight: "600" },
  submit: { marginTop: 16 },
});
