// Push con Expo (DECISIONS D5): registra el token con POST /v1/devices y abre
// el cobro al tocar un «¡Ya cayó!». El worker manda el push; aquí solo se
// registra y se navega.
import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { router } from "expo-router";
import { useEffect } from "react";
import { Platform } from "react-native";
import { api } from "./api/client";
import { API_MOCK } from "./api/config";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

/** Ruta a abrir según los datos del push (`chargeId` o `planId`). */
export function routeForNotification(
  data: Record<string, unknown> | undefined,
): string | null {
  if (!data) return null;
  if (typeof data.chargeId === "string")
    return `/cobro/${encodeURIComponent(data.chargeId)}`;
  if (typeof data.planId === "string") return "/planes";
  if (data.type === "chat.message") return "/chat";
  return null;
}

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
  if (!granted) return;
  const projectId =
    Constants.expoConfig?.extra?.eas?.projectId ??
    Constants.easConfig?.projectId;
  if (!projectId && !API_MOCK) return; // Sin proyecto de EAS no hay token de Expo.
  const { data: expoToken } = await Notifications.getExpoPushTokenAsync(
    projectId ? { projectId } : undefined,
  );
  await api.POST("/devices", {
    body: { expoToken, platform: Platform.OS === "ios" ? "ios" : "android" },
  });
}

/** Mientras haya sesión de operadora: registra el dispositivo y escucha toques. */
export function usePush(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;
    registerDevice().catch(() => {
      // Sin permiso o sin red: la app sigue; los avisos llegan por SSE y WhatsApp.
    });
    const open = (r: Notifications.NotificationResponse | null) => {
      const to = routeForNotification(r?.notification.request.content.data);
      if (to) router.push(to);
    };
    if (Platform.OS !== "web") {
      Notifications.getLastNotificationResponseAsync()
        .then(open)
        .catch(() => {});
    }
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    return () => sub.remove();
  }, [enabled]);
}
