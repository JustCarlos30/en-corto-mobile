// Las señales de dónde va la cuenta (lib/account-signals.ts), leídas de la API
// y al día: se vuelven a leer al enfocar la pantalla, al volver la app al
// frente y con los eventos que las cambian. Un paso `patient` de un plan que
// ella aprobó en el chat da de alta al cliente en el worker y solo avisa con
// `plan.updated` (no hay evento de pacientes): por eso ese evento recarga la
// lista de clientes.
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef } from "react";
import { AppState } from "react-native";
import { api } from "../api/client";
import { call } from "../api/errors";
import {
  type AccountSignals,
  calendarConnected,
  chargesInfo,
  clientsInfo,
  known,
  unchargedToday,
} from "../lib/account-signals";
import { mxDay } from "../lib/format";
import { useAppEvents } from "../state/events";
import { useApi } from "./useApi";

export interface AccountData {
  signals: AccountSignals;
  /** Para guardar lo de «Primeros pasos» por cuenta. */
  operatorId: string | null;
  reload(): void;
}

/** `pending`: pasos por aprobar (el chat ya carga los planes). */
export function useAccountSignals(pending: number | null): AccountData {
  const me = useApi(() => call(api.GET("/me")), []);
  const clients = useApi(
    () => call(api.GET("/patients", { params: { query: { limit: 1 } } })),
    [],
  );
  const charges = useApi(
    () => call(api.GET("/charges", { params: { query: { limit: 50 } } })),
    [],
  );
  const today = useApi(
    () => call(api.GET("/agenda", { params: { query: { day: mxDay() } } })),
    [],
  );
  const conns = useApi(() => call(api.GET("/connections")), []);

  const rMe = me.reload;
  const rClients = clients.reload;
  const rCharges = charges.reload;
  const rToday = today.reload;
  const rConns = conns.reload;
  const reload = useCallback(() => {
    for (const r of [rMe, rClients, rCharges, rToday, rConns])
      void r({ silent: true });
  }, [rMe, rClients, rCharges, rToday, rConns]);

  // La primera vez ya cargó al montar; después, cada vez que vuelve a la vista.
  const mounted = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (mounted.current) reload();
      mounted.current = true;
    }, [reload]),
  );
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") reload();
    });
    return () => sub.remove();
  }, [reload]);

  useAppEvents(["plan.updated"], (e) => {
    if (e.type === "reset") return reload();
    void rClients({ silent: true });
    void rCharges({ silent: true });
    void rToday({ silent: true });
    void rConns({ silent: true });
  });
  useAppEvents(["charge.updated", "payment.verified"], (e) => {
    if (e.type === "reset") return;
    void rCharges({ silent: true });
    void rToday({ silent: true });
  });
  useAppEvents(["bank.updated"], (e) => {
    if (e.type === "reset") return;
    void rMe({ silent: true });
  });

  const meData = known(me);
  const chargeItems = known(charges)?.items;
  const todayItems = known(today)?.items;
  const connItems = known(conns)?.items;
  const signals: AccountSignals = {
    pending,
    clients: clientsInfo(clients),
    charges: chargeItems ? chargesInfo(chargeItems) : null,
    today: todayItems ? unchargedToday(todayItems) : null,
    calendar: connItems ? calendarConnected(connItems) : null,
    bank: meData ? (meData.bank?.status ?? "none") : null,
    clientChannel: meData ? (meData.clientChannel ?? "template") : null,
    canCharge: meData ? meData.canCharge !== false : null,
  };

  return { signals, operatorId: me.data?.operatorId ?? null, reload };
}
