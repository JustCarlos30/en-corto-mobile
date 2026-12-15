// «Tu calendario»: conectar Google Calendar desde la app (DECISIONS D8). La usan
// la bienvenida después del alta y Ajustes; se comporta igual en las dos.
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, View } from "react-native";
import { api } from "../api/client";
import { call, errorMessage } from "../api/errors";
import type { Connection } from "../api/types";
import { useApi } from "../hooks/useApi";
import {
  type DemoChoice,
  useCalendarConnect,
} from "../hooks/useCalendarConnect";
import { colors, radius, themed } from "../theme/tokens";
import { Button, Card, Chip, Empty, ErrorBox, Loading, ui } from "./kit";
import { Text } from "./Text";

const STATE: Record<
  Connection["state"],
  { label: string; tone: "ok" | "wait" | "off" | "bad" }
> = {
  active: { label: "Conectada", tone: "ok" },
  closing: { label: "Desconectando…", tone: "wait" },
  invalid: { label: "Hay que reconectar", tone: "bad" },
  disconnected: { label: "Sin conectar", tone: "off" },
};

const DEMO_CHOICES: { value: DemoChoice; label: string }[] = [
  { value: "autorizado", label: "Autorizar" },
  { value: "cancelado", label: "Cancelar" },
  { value: "vencido", label: "Vencida" },
];

export function CalendarCard() {
  const conns = useApi(() => call(api.GET("/connections")), []);
  const [error, setError] = useState<string | null>(null);
  const [disconnecting, setDisconnecting] = useState(false);
  const connect = useCalendarConnect(() => void conns.reload({ silent: true }));

  // Al volver de otra pantalla o del navegador, se revisa el estado.
  const reload = conns.reload;
  useFocusEffect(
    useCallback(() => {
      void reload({ silent: true });
    }, [reload]),
  );

  async function disconnect(c: Connection) {
    setDisconnecting(true);
    setError(null);
    try {
      await call(
        api.POST("/connections/{provider}/disconnect", {
          params: { path: { provider: c.provider } },
        }),
      );
      await conns.reload({ silent: true });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setDisconnecting(false);
    }
  }

  if (conns.loading) return <Loading />;
  if (!conns.data)
    return (
      <ErrorBox
        message={conns.error ?? "No se pudo cargar."}
        onRetry={() => conns.reload()}
      />
    );
  if (!conns.data.available)
    return <Empty title="Las conexiones no están disponibles por ahora." />;

  const { outcome } = connect;
  return (
    <View style={ui.gapM}>
      {conns.data.items.map((c) => {
        const st = STATE[c.state];
        return (
          <Card key={c.provider} style={ui.gapS}>
            <View style={s.row}>
              <Text style={ui.strong}>{c.name}</Text>
              <Chip label={st.label} tone={st.tone} />
            </View>
            {c.account ? <Text style={ui.ink2}>{c.account}</Text> : null}
            <Text style={ui.ink3}>
              Solo leo tu agenda para saber quién tiene cita. No muevo nada sin
              tu aprobación.
            </Text>

            {connect.demoPending ? (
              <View style={s.demo}>
                <Text style={s.demoTitle}>
                  Modo demo: así regresaría Google
                </Text>
                <View style={s.demoRow}>
                  {DEMO_CHOICES.map((d) => (
                    <Button
                      key={d.value}
                      label={d.label}
                      kind={d.value === "autorizado" ? "primary" : "secondary"}
                      compact
                      style={s.demoBtn}
                      onPress={() => connect.demoChoose(d.value)}
                    />
                  ))}
                </View>
                <Button
                  label="Cerrar la ventana"
                  kind="ghost"
                  compact
                  onPress={() => connect.demoChoose("cerrado")}
                />
              </View>
            ) : c.state === "active" ? (
              <Button
                label="Desconectar"
                kind="secondary"
                compact
                onPress={() => disconnect(c)}
                busy={disconnecting}
              />
            ) : c.state !== "closing" ? (
              <Button
                label={c.state === "invalid" ? "Reconectar" : "Conectar"}
                compact
                hint="Abre una ventana segura para autorizar con Google"
                onPress={() => {
                  setError(null);
                  void connect.start(c.provider);
                }}
                busy={connect.busy}
              />
            ) : null}
            {connect.phase === "finishing" ? (
              <Text style={ui.ink3}>Confirmando con Google…</Text>
            ) : null}
          </Card>
        );
      })}

      {outcome?.kind === "connected" ? (
        <View style={s.good} accessibilityLiveRegion="polite">
          <Text style={ui.ink}>Listo, tu calendario quedó conectado.</Text>
        </View>
      ) : outcome?.kind === "already" ? (
        <View style={s.good} accessibilityLiveRegion="polite">
          <Text style={ui.ink}>Tu calendario ya estaba conectado.</Text>
        </View>
      ) : outcome ? (
        <View
          style={s.note}
          accessibilityLiveRegion="polite"
          accessibilityRole="alert"
        >
          <Text style={ui.ink}>{outcome.message}</Text>
          <Text style={ui.ink3}>
            No se conectó nada. Puedes volver a intentarlo.
          </Text>
        </View>
      ) : null}
      {error ? <ErrorBox message={error} /> : null}
    </View>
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
    good: {
      borderColor: colors.accent,
      borderWidth: 1,
      borderRadius: radius.surface,
      padding: 14,
    },
    note: {
      borderColor: colors.ink3,
      borderWidth: 1,
      borderRadius: radius.surface,
      padding: 14,
      gap: 4,
    },
    demo: {
      borderColor: colors.line,
      borderWidth: 1,
      borderStyle: "dashed",
      borderRadius: 12,
      padding: 12,
      gap: 8,
    },
    demoTitle: { color: colors.ink2, fontSize: 13, fontWeight: "600" },
    demoRow: { flexDirection: "row", gap: 8 },
    demoBtn: { flex: 1, paddingHorizontal: 6 },
  }),
);
