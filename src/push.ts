// Push con Expo (DECISIONS D5): registra el token con POST /v1/devices y
// atiende los cuatro tipos de `PushData` (payment.verified, plan.created,
// chat.message, patient.alert). El worker manda el push; aquí solo se registra, se muestra y
// se navega. La lógica vive en lib/push-controller.ts (probada en Node).
import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { router } from "expo-router";
import { useEffect, useSyncExternalStore } from "react";
import { Platform } from "react-native";
import { api, mockPushes } from "./api/client";
import { API_MOCK } from "./api/config";
import { ApiError, call, errorMessage } from "./api/errors";
import { type Banner, createPushController } from "./lib/push-controller";
import {
  PUSH_CHECKING,
  type PushFacts,
  type PushStatus,
  resolvePushStatus,
} from "./lib/push-status";
import { alerts } from "./state/alerts";
import { chatFocus } from "./state/chat-focus";
import { paidMoments } from "./state/paid";

// Con la app abierta no se muestra el banner del sistema: lo reemplaza el
// banner propio (ui/PushBanner.tsx), que respeta la navegación de la app.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: false,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export const push = createPushController({
  isChatOpen: () => chatFocus.get(),
  navigate: (route) => router.push(route as never),
  // Tocar el aviso de un pago también muestra su «¡Ya cayó!».
  onPayment: (chargeId) => paidMoments.show({ chargeId, source: "push" }),
  // Los avisos de pacientes que llegan por push (app cerrada) también van a Avisos.
  onAlert: (data, key) => alerts.addFromPush(data, key),
});

// Los listeners se registran al cargar el módulo (antes de montar la
// navegación) para no perder el toque que abrió la app en frío; la ruta queda
// pendiente hasta que haya sesión de operadora.
if (Platform.OS !== "web") {
  Notifications.addNotificationResponseReceivedListener((r) => {
    push.handleResponse(r);
  });
  Notifications.addNotificationReceivedListener((n) => {
    push.handleForeground(n);
  });
  Notifications.getLastNotificationResponseAsync()
    .then((r) => {
      if (push.handleResponse(r))
        void Notifications.clearLastNotificationResponseAsync();
    })
    .catch(() => {});
}

// Modo demo: los avisos que «manda el worker» simulado se muestran como
// notificación local (en web, directo como banner).
mockPushes?.((p) => {
  if (Platform.OS === "web") {
    push.handleForeground({
      request: {
        identifier: `demo-${Date.now()}`,
        content: { title: p.title, body: p.body, data: p.data },
      },
    });
    return;
  }
  void Notifications.scheduleNotificationAsync({
    content: { title: p.title, body: p.body, data: { ...p.data } },
    trigger: null,
  }).catch(() => {});
});

// Estado visible en Ajustes: antes un fallo del registro salía en silencio.
let status: PushStatus = PUSH_CHECKING;
const statusListeners = new Set<() => void>();
function setStatus(next: PushStatus) {
  status = next;
  for (const l of statusListeners) l();
}

export function usePushStatus(): PushStatus {
  return useSyncExternalStore(
    (l) => {
      statusListeners.add(l);
      return () => statusListeners.delete(l);
    },
    () => status,
    () => status,
  );
}

async function registerDevice(): Promise<void> {
  const projectId: string | undefined =
    Constants.expoConfig?.extra?.eas?.projectId ??
    Constants.easConfig?.projectId;
  const facts: PushFacts = {
    supported: Platform.OS !== "web" && Device.isDevice,
    mock: API_MOCK,
    granted: false,
    projectId,
    registered: false,
  };
  if (!facts.supported) return setStatus(resolvePushStatus(facts));
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("pagos", {
      name: "Pagos",
      importance: Notifications.AndroidImportance.HIGH,
    });
  }
  const current = await Notifications.getPermissionsAsync();
  facts.granted =
    current.granted || (await Notifications.requestPermissionsAsync()).granted;
  // Sin permiso, en la demo (avisos locales) o sin proyecto de EAS no hay token.
  if (!facts.granted || API_MOCK || !projectId)
    return setStatus(resolvePushStatus(facts));
  try {
    const { data: expoToken } = await Notifications.getExpoPushTokenAsync({
      projectId,
    });
    await call(
      api.POST("/devices", {
        body: {
          expoToken,
          platform: Platform.OS === "ios" ? "ios" : "android",
        },
      }),
    );
    facts.registered = true;
  } catch (e) {
    facts.failure =
      e instanceof ApiError
        ? errorMessage(e)
        : "No se pudo obtener el token de avisos de este teléfono (revisa la clave FCM / Firebase de la build).";
  }
  setStatus(resolvePushStatus(facts));
}

/** Mientras haya sesión de operadora: registra el dispositivo y navega con los avisos. */
export function usePush(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;
    setStatus(PUSH_CHECKING);
    registerDevice().catch(() => {
      setStatus(
        resolvePushStatus({
          supported: true,
          mock: false,
          granted: true,
          projectId: undefined,
          registered: false,
          failure: "No se pudo registrar este teléfono. Reintenta más tarde.",
        }),
      );
    });
    // Tras montar la navegación protegida: aplica el toque pendiente.
    const t = setTimeout(() => push.setReady(true), 0);
    return () => {
      clearTimeout(t);
      push.setReady(false);
    };
  }, [enabled]);
}

export function usePushBanner(): Banner | null {
  return useSyncExternalStore(push.subscribe, push.getBanner, push.getBanner);
}
