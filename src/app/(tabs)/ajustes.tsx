import { router, useFocusEffect } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { type ReactNode, useCallback, useState } from "react";
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import { api } from "../../api/client";
import { API_MOCK } from "../../api/config";
import { call, errorMessage } from "../../api/errors";
import type {
  BankStatus,
  Connection,
  NotificationPreferences,
} from "../../api/types";
import { useApi } from "../../hooks/useApi";
import { formatMoney, formatPhone, relativeAgo } from "../../lib/format";
import { useAuth } from "../../state/auth";
import { colors } from "../../theme/tokens";
import {
  Button,
  Card,
  Chip,
  Empty,
  ErrorBox,
  KV,
  Loading,
  Section,
  Title,
  ui,
} from "../../ui/kit";

const BANK: Record<
  BankStatus,
  { label: string; tone: "ok" | "wait" | "bad"; text: string }
> = {
  "por-registrar": {
    label: "Por registrar",
    tone: "wait",
    text: "Estamos registrando tu CLABE con el banco.",
  },
  pendiente: {
    label: "En revisión",
    tone: "wait",
    text: "El banco está revisando tu cuenta.",
  },
  activa: {
    label: "Activa",
    tone: "ok",
    text: "Tus cobros llegan a esta cuenta.",
  },
  rechazada: {
    label: "Rechazada",
    tone: "bad",
    text: "El banco rechazó la cuenta. Revisa la CLABE y el titular.",
  },
};

const CONNECTION: Record<
  Connection["state"],
  { label: string; tone: "ok" | "wait" | "off" | "bad" }
> = {
  active: { label: "Conectada", tone: "ok" },
  closing: { label: "Desconectando…", tone: "wait" },
  invalid: { label: "Hay que reconectar", tone: "bad" },
  disconnected: { label: "Sin conectar", tone: "off" },
};

const PREFS: {
  key: keyof NotificationPreferences;
  label: string;
  help: string;
}[] = [
  {
    key: "paymentVerified",
    label: "«¡Ya cayó!»",
    help: "Cuando el banco confirma un pago.",
  },
  {
    key: "planCreated",
    label: "Planes por aprobar",
    help: "Cuando el asistente propone algo.",
  },
  {
    key: "chatMessage",
    label: "Respuestas del asistente",
    help: "Mensajes nuevos en el chat.",
  },
  {
    key: "chargeUpdated",
    label: "Cambios en cobros",
    help: "Enviado, vencido, cancelado.",
  },
];

const PREF_DEFAULTS: Required<NotificationPreferences> = {
  paymentVerified: true,
  planCreated: true,
  chatMessage: true,
  chargeUpdated: false,
};

function Row({ children }: { children: ReactNode }) {
  return <View style={s.row}>{children}</View>;
}

export default function Ajustes() {
  const { logout } = useAuth();
  const me = useApi(() => call(api.GET("/me")), []);
  const conns = useApi(() => call(api.GET("/connections")), []);
  const prefs = useApi(() => call(api.GET("/notifications/preferences")), []);
  const sessions = useApi(() => call(api.GET("/auth/sessions")), []);
  const memory = useApi(() => call(api.GET("/memory")), []);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  // Al volver del navegador (Google) o del perfil, refresca lo que pudo cambiar.
  useFocusEffect(
    useCallback(() => {
      void me.reload({ silent: true });
      void conns.reload({ silent: true });
    }, [me.reload, conns.reload]),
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

  const connect = (c: Connection) =>
    act(`conn-${c.provider}`, async () => {
      const { url } = await call(
        api.POST("/connections/{provider}/connect", {
          params: { path: { provider: c.provider } },
        }),
      );
      // Se abre en el navegador del sistema: la autorización ocurre con Google, no en la app.
      await WebBrowser.openBrowserAsync(url);
      await conns.reload({ silent: true });
    });

  const disconnect = (c: Connection) =>
    act(`conn-${c.provider}`, async () => {
      await call(
        api.POST("/connections/{provider}/disconnect", {
          params: { path: { provider: c.provider } },
        }),
      );
      await conns.reload({ silent: true });
    });

  const setPref = (key: keyof NotificationPreferences, value: boolean) =>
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
    void conns.reload({ silent: true });
    void prefs.reload({ silent: true });
    void sessions.reload({ silent: true });
    void memory.reload({ silent: true });
  };

  const bank = me.data ? BANK[me.data.bank.status] : null;
  const p = { ...PREF_DEFAULTS, ...prefs.data };

  return (
    <ScrollView
      style={ui.page}
      contentContainerStyle={ui.pad}
      refreshControl={
        <RefreshControl
          refreshing={me.refreshing}
          onRefresh={reloadAll}
          tintColor={colors.accent}
        />
      }
    >
      <Title>Ajustes</Title>
      {actionError ? <ErrorBox message={actionError} /> : null}

      <Section
        title="Perfil"
        right={
          me.data ? (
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
            <KV k="Nombre" v={me.data.profile.name} />
            <KV k="Consultorio" v={me.data.profile.clinic} />
            {me.data.profile.specialty ? (
              <KV k="Especialidad" v={me.data.profile.specialty} />
            ) : null}
            <KV k="Tu número" v={formatPhone(me.data.phone)} />
            <KV k="Precio" v={formatMoney(me.data.profile.priceMinor)} />
            <KV
              k="Anticipo"
              v={
                me.data.profile.depositMinor
                  ? formatMoney(me.data.profile.depositMinor)
                  : "Sin anticipo"
              }
            />
          </Card>
        ) : (
          <ErrorBox
            message={me.error ?? "No se pudo cargar."}
            onRetry={() => me.reload()}
          />
        )}
      </Section>

      {me.data && bank ? (
        <Section title="Cuenta para cobrar">
          <Card style={ui.gapS}>
            <Row>
              <Text style={ui.strong}>CLABE {me.data.profile.clabeMasked}</Text>
              <Chip label={bank.label} tone={bank.tone} />
            </Row>
            <Text style={ui.ink2}>{me.data.profile.holder}</Text>
            <Text style={ui.ink3}>{bank.text}</Text>
          </Card>
        </Section>
      ) : null}

      <Section title="Conexiones">
        {conns.loading ? (
          <Loading />
        ) : conns.data && !conns.data.available ? (
          <Empty title="Las conexiones no están disponibles por ahora." />
        ) : conns.data ? (
          conns.data.items.map((c) => {
            const st = CONNECTION[c.state];
            return (
              <Card key={c.provider} style={ui.gapS}>
                <Row>
                  <Text style={ui.strong}>{c.name}</Text>
                  <Chip label={st.label} tone={st.tone} />
                </Row>
                {c.account ? <Text style={ui.ink2}>{c.account}</Text> : null}
                <Text style={ui.ink3}>
                  Solo leo tu agenda para saber quién tiene cita. No muevo nada.
                </Text>
                {c.state === "active" ? (
                  <Button
                    label="Desconectar"
                    kind="secondary"
                    compact
                    onPress={() => disconnect(c)}
                    busy={busy === `conn-${c.provider}`}
                  />
                ) : c.state !== "closing" ? (
                  <Button
                    label={c.state === "invalid" ? "Reconectar" : "Conectar"}
                    compact
                    hint="Abre el navegador para autorizar con Google"
                    onPress={() => connect(c)}
                    busy={busy === `conn-${c.provider}`}
                  />
                ) : null}
              </Card>
            );
          })
        ) : (
          <ErrorBox
            message={conns.error ?? "No se pudo cargar."}
            onRetry={() => conns.reload()}
          />
        )}
      </Section>

      <Section title="Avisos en este teléfono">
        {prefs.loading ? (
          <Loading />
        ) : prefs.error && !prefs.data ? (
          <ErrorBox message={prefs.error} onRetry={() => prefs.reload()} />
        ) : (
          <Card>
            {PREFS.map((x) => (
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
          <Text style={s.demo}>
            Modo demo: los datos se reinician al cerrar la app.
          </Text>
        ) : null}
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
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
});
