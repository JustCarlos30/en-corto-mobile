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
import { type Banner, createPushController } from "./lib/push-controller";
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

async function registerDevice(): Promise<void> {
  if (Platform.OS === "web" || !Device.isDevice) return;
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("pagos", {
      name: "Pagos",
      importance: Notifications.AndroidImportance.HIGH,
    });
  }
  const current = await Notifications.getPermissionsAsync();
  const granted =
    current.granted || (await Notifications.requestPermissionsAsync()).granted;
  if (!granted || API_MOCK) return; // En la demo los avisos son locales.
  const projectId =
    Constants.expoConfig?.extra?.eas?.projectId ??
    Constants.easConfig?.projectId;
  if (!projectId) return; // Sin proyecto de EAS no hay token de Expo.
  const { data: expoToken } = await Notifications.getExpoPushTokenAsync({
    projectId,
  });
  await api.POST("/devices", {
    body: { expoToken, platform: Platform.OS === "ios" ? "ios" : "android" },
  });
}

/** Mientras haya sesión de operadora: registra el dispositivo y navega con los avisos. */
export function usePush(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;
    registerDevice().catch(() => {
      // Sin permiso o sin red: la app sigue; los avisos llegan por la conexión en vivo.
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
