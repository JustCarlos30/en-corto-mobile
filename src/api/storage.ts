import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import type { RefreshStorage } from "./session";

const KEY = "en-corto.refresh";

/**
 * Refresh token en el llavero del sistema (Keychain / Keystore). En web no hay
 * almacenamiento seguro: se queda solo en memoria y al recargar hay que volver
 * a entrar (mejor eso que dejarlo en localStorage).
 */
export function createRefreshStorage(): RefreshStorage {
  if (Platform.OS === "web") {
    let value: string | null = null;
    return {
      get: async () => value,
      set: async (t) => {
        value = t;
      },
      clear: async () => {
        value = null;
      },
    };
  }
  return {
    get: () => SecureStore.getItemAsync(KEY),
    set: (t) =>
      SecureStore.setItemAsync(KEY, t, {
        keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK,
      }),
    clear: () => SecureStore.deleteItemAsync(KEY),
  };
}
