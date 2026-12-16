import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { type ReactNode, useCallback, useRef, useState } from "react";
import {
  RefreshControl,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Switch,
  View,
} from "react-native";
import { api, mockControls } from "../api/client";
import { API_MOCK } from "../api/config";
import { call, errorMessage } from "../api/errors";
import { useApi } from "../hooks/useApi";
import { depositSummary } from "../lib/deposit";
import { formatMoney, formatPhone, relativeAgo } from "../lib/format";
import {
  PUSH_PREFS,
  type PushPrefKey,
  withPrefDefaults,
} from "../lib/notifications";
import {
  UNCONFIRMED_OPTIONS,
  type UnconfirmedHours,
  unconfirmedHelp,
  unconfirmedHours,
} from "../lib/unconfirmed";
import { usePushStatus } from "../push";
import { useUnreadAlerts } from "../state/alerts";
import { useAuth } from "../state/auth";
import { useVocab } from "../state/business";
import { colors, themed } from "../theme/tokens";
import { BankCard } from "../ui/BankCard";
import { CalendarCard } from "../ui/CalendarCard";
import {
  Button,
  Card,
  Chip,
  Empty,
  ErrorBox,
  KV,
  Loading,
  Section,
  Segmented,
  Title,
  ui,
} from "../ui/kit";
import { Text } from "../ui/Text";

function Row({ children }: { children: ReactNode }) {
  return <View style={s.row}>{children}</View>;
}

export default function Ajustes() {
  const { logout } = useAuth();
  const v = useVocab();
  const me = useApi(() => call(api.GET("/me")), []);
  const prefs = useApi(() => call(api.GET("/notifications/preferences")), []);
  const sessions = useApi(() => call(api.GET("/auth/sessions")), []);
  const memory = useApi(() => call(api.GET("/memory")), []);
  const [actionError, setActionError] = useState<string | null>(null);
  // «Memoria» del menú abre aquí, ya en «Lo que recuerdo» (`?ver=memoria`).
  const { ver } = useLocalSearchParams<{ ver?: string }>();
  const scroll = useRef<ScrollViewInstance | null>(null);
  const jumped = useRef(false);
  const onMemoryLayout = (y: number) => {
    if (ver !== "memoria" || jumped.current) return;
    jumped.current = true;
    setTimeout(() => scroll.current?.scrollTo({ y, animated: true }), 50);
  };
  const [busy, setBusy] = useState<string | null>(null);

  const unread = useUnreadAlerts();
  const pushStatus = usePushStatus();
  const [offline, setOffline] = useState(false);

  // Al volver del perfil, refresca lo que pudo cambiar.
  useFocusEffect(
    useCallback(() => {
      void me.reload({ silent: true });
    }, [me.reload]),
  );

  async function act(key: string, fn: () => Promise<unknown>) {
    setBusy(key);
    setActionError(null);
    try {
      await fn();
    } catch (e) {
      setActionError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  const setPref = (key: PushPrefKey, value: boolean) =>
    act(`pref-${key}`, async () => {
      prefs.setData((p) => ({ ...p, [key]: value }));
      try {
        const updated = await call(
          api.PATCH("/notifications/preferences", { body: { [key]: value } }),
        );
        prefs.setData(() => updated);
      } catch (e) {
        prefs.setData((p) => ({ ...p, [key]: !value }));
        throw e;
      }
    });

  // Optimista: se ve de inmediato y, si el servidor no lo acepta, vuelve al valor
  // anterior y muestra su mensaje tal cual (p. ej. el 422 de horas inválidas).
  const setUnconfirmed = (hours: UnconfirmedHours) => {
    const before = unconfirmedHours(me.data);
    if (hours === before) return Promise.resolve();
    return act("unconfirmed", async () => {
      me.setData((m) => (m ? { ...m, unconfirmedAlertHours: hours } : m));
      try {
        const updated = await call(
          api.PATCH("/me", { body: { unconfirmedAlertHours: hours } }),
        );
        me.setData(() => updated);
      } catch (e) {
        me.setData((m) => (m ? { ...m, unconfirmedAlertHours: before } : m));
        throw e;
      }
    });
  };

  const revoke = (id: string) =>
    act(`ses-${id}`, async () => {
      await call(
        api.DELETE("/auth/sessions/{id}", { params: { path: { id } } }),
      );
      await sessions.reload({ silent: true });
    });

  const forget = (id: string) =>
    act(`mem-${id}`, async () => {
      await call(api.DELETE("/memory/{id}", { params: { path: { id } } }));
      memory.setData((m) =>
        m ? { ...m, items: m.items.filter((f) => f.id !== id) } : m,
      );
    });

  const reloadAll = () => {
    void me.reload();
    void prefs.reload({ silent: true });
    void sessions.reload({ silent: true });
    void memory.reload({ silent: true });
  };

  const profile = me.data?.profile;
  const p = withPrefDefaults(prefs.data);

  return (
    <ScrollView
      ref={scroll}
      style={ui.page}
      contentContainerStyle={ui.pad}
      refreshControl={
        <RefreshControl
          refreshing={me.refreshing}
          onRefresh={reloadAll}
          tintColor={colors.accentText}
        />
      }
    >
      <Title>Ajustes</Title>
      {actionError ? <ErrorBox message={actionError} /> : null}

      <Section
        title="Perfil"
        right={
          profile ? (
            <Button
              label="Editar"
              kind="ghost"
              compact
              onPress={() => router.push("/perfil")}
            />
          ) : null
        }
      >
        {me.loading ? (
          <Loading />
        ) : me.data ? (
          <Card>
            {profile ? (
              <>
                <KV k="Nombre" v={profile.name} />
                <KV k="Consultorio" v={profile.clinic} />
                {profile.specialty ? (
                  <KV k="Especialidad" v={profile.specialty} />
                ) : null}
              </>
            ) : null}
            {me.data.phone ? (
              <KV k="Tu número" v={formatPhone(me.data.phone)} />
            ) : null}
            {profile ? (
              <>
                <KV k="Precio" v={formatMoney(profile.priceMinor)} />
                <KV
                  k="Anticipo"
                  v={depositSummary(
                    {
                      depositMinor: profile.depositMinor,
                      // Un servidor anterior no lo manda: cuenta como 0.
                      depositPercent: profile.depositPercent ?? 0,
                    },
                    profile.priceMinor,
                  )}
                />
              </>
            ) : (
              <Text style={ui.ink3}>
                Cuenta de la plataforma: sin perfil ni cuenta propia.
              </Text>
            )}
          </Card>
        ) : (
          <ErrorBox
            message={me.error ?? "No se pudo cargar."}
            onRetry={() => me.reload()}
          />
        )}
      </Section>

      {profile ? (
        <Section title="Tu cuenta bancaria">
          <BankCard />
        </Section>
      ) : null}

      <Section title="Tu calendario">
        <CalendarCard />
      </Section>

      <Section title="Tu equipo">
        <Card style={ui.gapS}>
          <Text style={ui.ink2}>
            Cómo habla y trabaja tu equipo: voz, trato y reglas.
          </Text>
          <Button
            label="El alma de tu equipo"
            kind="secondary"
            compact
            onPress={() => router.push("/alma")}
          />
        </Card>
        <Card style={ui.gapS}>
          <Text style={ui.ink2}>
            Quién propone qué en cada plan y qué no hace sin tu aprobación.
          </Text>
          <Button
            label="Ver Tu equipo"
            kind="secondary"
            compact
            onPress={() => router.push("/equipo")}
          />
        </Card>
        <Card style={ui.gapS}>
          <Text style={ui.ink2}>
            Lo que tus pacientes hacen en WhatsApp: pagos, mensajes y cambios de
            cita.
          </Text>
          <Button
            label={unread > 0 ? `Ver avisos (${unread} nuevos)` : "Ver avisos"}
            kind="secondary"
            compact
            onPress={() => router.push("/avisos")}
          />
        </Card>
      </Section>

      <Section title="Notificaciones en este teléfono">
        {prefs.loading ? (
          <Loading />
        ) : prefs.error && !prefs.data ? (
          <ErrorBox message={prefs.error} onRetry={() => prefs.reload()} />
        ) : (
          <Card>
            <View style={s.pref}>
              <View style={ui.grow}>
                <Text style={ui.ink}>{pushStatus.label}</Text>
                {pushStatus.detail ? (
                  <Text style={ui.ink3}>{pushStatus.detail}</Text>
                ) : null}
              </View>
              <Chip
                label={
                  pushStatus.state === "active"
                    ? "Activados"
                    : pushStatus.state === "checking"
                      ? "Revisando"
                      : "Sin avisos"
                }
                tone={pushStatus.state === "active" ? "ok" : undefined}
              />
            </View>
            {PUSH_PREFS.map((x) => (
              <View key={x.key} style={s.pref}>
                <View style={ui.grow}>
                  <Text style={ui.ink}>{x.label}</Text>
                  <Text style={ui.ink3}>{x.help}</Text>
                </View>
                <Switch
                  value={!!p[x.key]}
                  onValueChange={(v) => setPref(x.key, v)}
                  disabled={busy === `pref-${x.key}`}
                  accessibilityLabel={`Avisos: ${x.label}`}
                  trackColor={{ true: colors.accent, false: colors.line }}
                  thumbColor={colors.ink}
                />
              </View>
            ))}
          </Card>
        )}
      </Section>

      {profile ? (
        <Section title="Citas sin confirmar">
          <Card style={ui.gapS}>
            <Text style={ui.ink}>Avisarme de citas sin confirmar</Text>
            <Text style={ui.ink3}>{unconfirmedHelp(v.client)}</Text>
            <Segmented
              label="Avisarme de citas sin confirmar"
              options={[...UNCONFIRMED_OPTIONS]}
              value={`${unconfirmedHours(me.data)}`}
              onChange={(x) => {
                if (busy === "unconfirmed") return;
                void setUnconfirmed(Number(x) as UnconfirmedHours);
              }}
            />
          </Card>
        </Section>
      ) : null}

      <Section title="Sesiones abiertas">
        {sessions.loading ? (
          <Loading />
        ) : sessions.data ? (
          sessions.data.items.map((x) => (
            <Card key={x.id} style={ui.gapS}>
              <Row>
                <Text style={ui.strong}>
                  {x.label ?? "Dispositivo sin nombre"}
                </Text>
                {x.current ? <Chip label="Este teléfono" tone="ok" /> : null}
              </Row>
              <Text style={ui.ink3}>
                Abierta {relativeAgo(x.createdAt)} · usada{" "}
                {relativeAgo(x.lastUsedAt)}
              </Text>
              {!x.current ? (
                <Button
                  label="Cerrar esa sesión"
                  kind="secondary"
                  compact
                  onPress={() => revoke(x.id)}
                  busy={busy === `ses-${x.id}`}
                />
              ) : null}
            </Card>
          ))
        ) : (
          <ErrorBox
            message={sessions.error ?? "No se pudo cargar."}
            onRetry={() => sessions.reload()}
          />
        )}
      </Section>

      <View onLayout={(e) => onMemoryLayout(e.nativeEvent.layout.y)} />
      <Section title="Lo que recuerdo">
        {memory.loading ? (
          <Loading />
        ) : memory.data && !memory.data.available ? (
          <Empty title="La memoria no está disponible por ahora." />
        ) : memory.data?.items.length ? (
          memory.data.items.map((f) => (
            <Card key={f.id} style={ui.gapS}>
              <Text style={ui.ink2}>{f.subject}</Text>
              <Text style={ui.ink}>{f.fact}</Text>
              <Button
                label="Olvidar"
                kind="ghost"
                compact
                onPress={() => forget(f.id)}
                busy={busy === `mem-${f.id}`}
              />
            </Card>
          ))
        ) : memory.data ? (
          <Empty
            title="No recuerdo nada todavía."
            text="Solo guardo lo que tú apruebas."
          />
        ) : (
          <ErrorBox
            message={memory.error ?? "No se pudo cargar."}
            onRetry={() => memory.reload()}
          />
        )}
      </Section>

      <View style={s.logout}>
        <Button
          label="Cerrar sesión"
          kind="danger"
          onPress={() => act("logout", logout)}
          busy={busy === "logout"}
        />
        {API_MOCK ? (
          <>
            <View style={s.pref}>
              <View style={ui.grow}>
                <Text style={ui.ink2}>Demo: simular «no disponible»</Text>
                <Text style={ui.ink3}>
                  El servidor responde 503 con Retry-After.
                </Text>
              </View>
              <Switch
                value={offline}
                onValueChange={(v) => {
                  setOffline(v);
                  mockControls?.setUnavailable(v);
                }}
                accessibilityLabel="Demo: simular servidor no disponible"
                trackColor={{ true: colors.accent, false: colors.line }}
                thumbColor={colors.ink}
              />
            </View>
            <Text style={s.demo}>
              Modo demo: los datos se reinician al cerrar la app.
            </Text>
          </>
        ) : null}
      </View>
    </ScrollView>
  );
}

const s = themed(() =>
  StyleSheet.create({
    row: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
    },
    pref: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingVertical: 10,
    },
    logout: { marginTop: 32, gap: 10 },
    demo: { color: colors.ink3, fontSize: 13, textAlign: "center" },
  }),
);
