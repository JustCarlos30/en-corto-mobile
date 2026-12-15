// Acciones rápidas sin escribirle una frase a En Corto: cobrar, recordar, marcar
// asistencia, reagendar y escribirle a un paciente. Cada una arma un plan con
// POST /plans (pasos de texto en el mismo formato que los del asistente) y la
// tarjeta para aprobarlo queda aquí mismo. No se hace nada hasta que ella toca
// «Aprobar». Si el servidor rechaza el paso, se muestra su motivo tal cual.
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { api } from "../api/client";
import { call, errorMessage } from "../api/errors";
import type { Plan } from "../api/types";
import { useApi } from "../hooks/useApi";
import { dayLabel, dayTitle, shiftDay } from "../lib/agenda";
import { cap } from "../lib/business";
import {
  formatDateTime,
  formatMoney,
  formatTime,
  mxDay,
  pesosInput,
} from "../lib/format";
import {
  ATTENDANCE_OPTIONS,
  type AttendanceValue,
  attendanceStep,
  type ChargeForm,
  canMove,
  chargeStep,
  MESSAGE_MAX,
  MESSAGE_RULE,
  messageBlocked,
  messageStep,
  moveStep,
  mxIso,
  type RemindOption,
  remindOptions,
  remindStep,
} from "../lib/quick-actions";
import { useVocab } from "../state/business";
import { colors, themed } from "../theme/tokens";
import { Icon } from "../ui/Icon";
import {
  Button,
  Card,
  Empty,
  ErrorBox,
  Field,
  Loading,
  Segmented,
  Title,
  ui,
} from "../ui/kit";
import { PlanCard, PlanSummary } from "../ui/PlanCard";
import { Text } from "../ui/Text";

type Kind = "cobrar" | "recordar" | "asistencia" | "mover" | "mensaje";

const titleFor = (kind: Kind, client: string): string =>
  ({
    cobrar: "Nueva cita y cobro",
    recordar: "Mandar recordatorio",
    asistencia: "Marcar asistencia",
    mover: "Reagendar una cita",
    mensaje: `Mensaje al ${client}`,
  })[kind];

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

/** Día con flechas (‹ ›): el mismo selector para cobrar y para reagendar. */
function DayPicker({
  day,
  onChange,
  error,
}: {
  day: string;
  onChange: (d: string) => void;
  error?: string;
}) {
  const today = mxDay();
  return (
    <View>
      <Text style={s.label}>Día</Text>
      <View style={s.dayRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Día anterior"
          onPress={() => onChange(shiftDay(day, -1))}
          style={({ pressed }) => [s.dayBtn, pressed && s.dayBtnPressed]}
        >
          <Icon name="chevron-izq" size={20} color={colors.ink} />
        </Pressable>
        <Text style={s.dayText} accessibilityLiveRegion="polite">
          {dayTitle(day, today)} · {dayLabel(day)}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Día siguiente"
          onPress={() => onChange(shiftDay(day, 1))}
          style={({ pressed }) => [s.dayBtn, pressed && s.dayBtnPressed]}
        >
          <Icon name="chevron" size={20} color={colors.ink} />
        </Pressable>
      </View>
      {error ? <Text style={s.fieldError}>{error}</Text> : null}
    </View>
  );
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
  const v = useVocab();
  const today = mxDay();
  const [alias, setAlias] = useState(initial.alias ?? "");
  const [amount, setAmount] = useState(initial.amount ?? "");
  const [day, setDay] = useState(initial.day ?? today);
  const [time, setTime] = useState(initial.time ?? nextHour());
  const [concept, setConcept] = useState(initial.concept ?? cap(v.visit));
  const [errors, setErrors] = useState<
    Partial<Record<keyof ChargeForm, string>>
  >({});

  // El monto sale del perfil (el precio de su consulta) si no se trae uno.
  const me = useApi(() => call(api.GET("/me")), []);
  const price = me.data?.profile?.priceMinor;
  useEffect(() => {
    if (price && !initial.amount) setAmount((a) => a || pesosInput(price));
  }, [price, initial.amount]);

  // Sugerencias de clientes mientras escribe el nombre.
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
    const p = me.data?.profile;
    // Los cobros de formulario no toman el anticipo de la cuenta: va explícito.
    const deposit = p
      ? {
          depositMinor: p.depositMinor,
          depositPercent: p.depositPercent ?? 0,
        }
      : undefined;
    const r = chargeStep({ alias, amount, day, time, concept }, deposit);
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
        label={cap(v.client)}
        value={alias}
        onChangeText={setAlias}
        autoCapitalize="words"
        placeholder="Nombre como lo tienes en tu lista"
        error={errors.alias}
      />
      {suggestions.length > 0 ? (
        <View style={s.chips} accessibilityLabel="Coinciden">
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
      <DayPicker day={day} onChange={setDay} error={errors.day} />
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
        Lo preparo y tú lo apruebas. No se manda nada antes.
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

/** Reagendar: elegir la cita (si no viene elegida), el día y la hora nuevos. */
function MoverForm({
  chargeId,
  onStep,
  busy,
}: {
  chargeId?: string;
  onStep: (step: string) => void;
  busy: boolean;
}) {
  const [picked, setPicked] = useState<string | undefined>(chargeId);
  const from = mxDay();
  const list = useApi(
    () =>
      chargeId
        ? Promise.resolve({ items: [], nextCursor: null })
        : call(
            api.GET("/charges", {
              params: { query: { from, to: mxDay(new Date(), 30), limit: 50 } },
            }),
          ),
    [chargeId, from],
  );
  const one = useApi(
    () =>
      picked
        ? call(api.GET("/charges/{id}", { params: { path: { id: picked } } }))
        : Promise.resolve(null),
    [picked],
  );
  const charge = one.data ?? undefined;
  const [day, setDay] = useState("");
  const [time, setTime] = useState("");
  const [errors, setErrors] = useState<
    Partial<Record<"chargeId" | "day" | "time", string>>
  >({});

  // Al elegir la cita, el formulario arranca en su fecha actual.
  useEffect(() => {
    if (charge) {
      setDay(mxDay(new Date(charge.appointmentAt)));
      setTime(formatTime(charge.appointmentAt));
      setErrors({});
    }
  }, [charge]);

  if (!picked) {
    const upcoming = (list.data?.items ?? [])
      .filter((c) => canMove(c) && Date.parse(c.appointmentAt) > Date.now())
      .sort((a, b) => a.appointmentAt.localeCompare(b.appointmentAt));
    return (
      <View style={ui.gapM}>
        <Text style={ui.ink2}>¿Qué cita quieres mover?</Text>
        {list.loading ? (
          <Loading />
        ) : list.error ? (
          <ErrorBox message={list.error} onRetry={() => list.reload()} />
        ) : upcoming.length === 0 ? (
          <Empty
            title="No hay citas que se puedan mover."
            text="Aquí salen las próximas citas agendadas, sin las canceladas, las ya cerradas ni las que tienen un cobro por revisar."
          />
        ) : (
          upcoming.map((c) => (
            <Card
              key={c.id}
              onPress={() => setPicked(c.id)}
              label={`${c.patient.alias}, ${formatDateTime(c.appointmentAt)}`}
              style={s.pick}
            >
              <View style={ui.grow}>
                <Text style={ui.strong}>{c.patient.alias}</Text>
                <Text style={ui.ink2}>{formatDateTime(c.appointmentAt)}</Text>
              </View>
              <Text style={s.pickGo}>Elegir</Text>
            </Card>
          ))
        )}
      </View>
    );
  }
  if (one.loading) return <Loading />;
  if (!charge)
    return (
      <ErrorBox
        message={one.error ?? "No encontré esa cita."}
        onRetry={() => one.reload()}
      />
    );
  if (!canMove(charge))
    return (
      <ErrorBox message="Esta cita ya no se puede mover: está cancelada, cerrada o su cobro está por revisar." />
    );

  function submit() {
    if (!charge) return;
    const r = moveStep(
      { chargeId: charge.id, day, time },
      charge.appointmentAt,
      Date.now(),
    );
    if (!r.ok) {
      setErrors(r.errors);
      return;
    }
    setErrors({});
    onStep(r.step);
  }

  return (
    <View>
      <Card style={s.current}>
        <Text style={ui.ink3}>Cita de</Text>
        <Text style={ui.strong}>{charge.patient.alias}</Text>
        <Text style={ui.ink2}>
          Ahora: {formatDateTime(charge.appointmentAt)}
        </Text>
        {charge.status === "verified" ? (
          <Text style={ui.ink3}>
            Ya pagó {formatMoney(charge.amountMinor)}: seguirá pagada con la
            fecha nueva.
          </Text>
        ) : null}
        {!chargeId ? (
          <Button
            label="Elegir otra"
            kind="ghost"
            compact
            onPress={() => setPicked(undefined)}
          />
        ) : null}
      </Card>
      <View style={s.gap} />
      <DayPicker day={day} onChange={setDay} error={errors.day} />
      <Field
        label="Hora nueva"
        value={time}
        onChangeText={setTime}
        keyboardType="numbers-and-punctuation"
        placeholder="10:30"
        help="Hora de México, de 00:00 a 23:59."
        error={errors.time}
      />
      <Text style={ui.ink3}>
        Cambia solo la fecha; el cobro no se toca. Si ella te escribió en las
        últimas 24 h se le avisa; si no, tendrás que avisarle tú. Tú apruebas
        antes.
      </Text>
      <View style={s.submit}>
        <Button
          label="Preparar cambio"
          onPress={submit}
          busy={busy}
          disabled={busy}
        />
      </View>
    </View>
  );
}

/** Mensaje libre a un paciente: la regla de las 24 h va antes de escribir. */
function MensajeForm({
  patientId,
  onStep,
  busy,
}: {
  patientId: string;
  onStep: (step: string) => void;
  busy: boolean;
}) {
  const patient = useApi(
    () =>
      call(api.GET("/patients/{id}", { params: { path: { id: patientId } } })),
    [patientId],
  );
  const [text, setText] = useState("");
  const [errors, setErrors] = useState<
    Partial<Record<"phone" | "text", string>>
  >({});
  if (patient.loading) return <Loading />;
  if (!patient.data)
    return (
      <ErrorBox
        message={patient.error ?? "No encontré a ese cliente."}
        onRetry={() => patient.reload()}
      />
    );
  const p = patient.data;
  const blocked = messageBlocked(p);
  const left = MESSAGE_MAX - text.trim().length;

  function submit() {
    const r = messageStep({ phone: p.phone, text });
    if (!r.ok) {
      setErrors(r.errors);
      return;
    }
    setErrors({});
    onStep(r.step);
  }

  return (
    <View>
      <Card style={s.current}>
        <Text style={ui.ink3}>Para</Text>
        <Text style={ui.strong}>{p.alias}</Text>
      </Card>
      <View style={s.rule}>
        <Text style={s.ruleTitle}>Cuándo se puede</Text>
        <Text style={ui.ink2}>{MESSAGE_RULE}</Text>
      </View>
      {blocked ? (
        <ErrorBox message={blocked} />
      ) : (
        <>
          <Field
            label="Mensaje"
            value={text}
            onChangeText={setText}
            multiline
            maxLength={MESSAGE_MAX + 40}
            placeholder="Hola, ¿te queda bien a las 5?"
            style={s.textarea}
            error={errors.text ?? errors.phone}
            help={`${left >= 0 ? `Te quedan ${left}` : `Te pasas ${-left}`} caracteres. Va tal cual, como mensaje libre.`}
          />
          <Text style={ui.ink3}>
            Lo preparo y tú lo apruebas. No se manda nada antes.
          </Text>
          <View style={s.submit}>
            <Button
              label="Preparar mensaje"
              onPress={submit}
              busy={busy}
              disabled={busy}
            />
          </View>
        </>
      )}
    </View>
  );
}

export default function Accion() {
  const p = useLocalSearchParams<{
    kind?: string;
    chargeId?: string;
    alias?: string;
    patientId?: string;
    amountMinor?: string;
    concept?: string;
    day?: string;
  }>();
  const v = useVocab();
  const kind: Kind =
    p.kind === "recordar" ||
    p.kind === "asistencia" ||
    p.kind === "mover" ||
    p.kind === "mensaje"
      ? p.kind
      : "cobrar";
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
      <Stack.Screen options={{ title: titleFor(kind, v.client) }} />
      <Title
        sub={
          kind === "cobrar"
            ? "Sin escribirle a En Corto."
            : kind === "mensaje"
              ? "Un texto tuyo, directo a su WhatsApp."
              : kind === "mover"
                ? "Cambias la fecha; tú apruebas antes de que se mueva."
                : `Cita${subject}`
        }
      >
        {titleFor(kind, v.client)}
      </Title>

      {plan ? (
        <View>
          {result === null ? (
            <PlanCard
              plan={plan}
              onSettled={(done) => setResult(done ?? "rejected")}
              onStale={() => setResult("rejected")}
            />
          ) : result === "rejected" ? (
            <Card>
              <Text style={ui.strong}>Lo rechazaste. No se hizo nada.</Text>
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
          ) : kind === "mover" ? (
            <MoverForm chargeId={p.chargeId} onStep={propose} busy={busy} />
          ) : kind === "mensaje" && p.patientId ? (
            <MensajeForm patientId={p.patientId} onStep={propose} busy={busy} />
          ) : (
            <ErrorBox message="Falta la cita. Vuelve y elige una." />
          )}
        </View>
      )}
    </ScrollView>
  );
}

const s = themed(() =>
  StyleSheet.create({
    error: { marginBottom: 12 },
    label: {
      color: colors.ink2,
      fontSize: 14,
      fontWeight: "600",
      marginBottom: 6,
    },
    dayBtn: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 1,
      borderColor: colors.line,
    },
    dayBtnPressed: { backgroundColor: colors.surface },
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
    fieldError: {
      color: colors.danger,
      fontSize: 13,
      marginTop: -8,
      marginBottom: 12,
    },
    gap: { height: 16 },
    current: { gap: 2 },
    pick: { flexDirection: "row", alignItems: "center", gap: 12 },
    pickGo: { color: colors.accentText, fontSize: 14, fontWeight: "700" },
    rule: {
      borderColor: colors.line,
      borderWidth: 1,
      borderRadius: 12,
      padding: 14,
      gap: 4,
      marginVertical: 14,
    },
    ruleTitle: {
      color: colors.ink3,
      fontSize: 12,
      fontWeight: "600",
      letterSpacing: 0.5,
      textTransform: "uppercase",
    },
    textarea: { minHeight: 110, paddingTop: 12, textAlignVertical: "top" },
  }),
);
