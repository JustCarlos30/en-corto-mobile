// Lo que se guarda en este teléfono y no viaja al backend: el tema, el avance
// del alta (sin la CLABE completa) y si ya se vio la bienvenida. Llavero en
// nativo, localStorage en web. Si no hay dónde guardar, vale para esta sesión.
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const memory = new Map<string, string>();

function web(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export const localStore = {
  async get(key: string): Promise<string | null> {
    try {
      if (Platform.OS === "web")
        return web()?.getItem(key) ?? memory.get(key) ?? null;
      return (await SecureStore.getItemAsync(key)) ?? memory.get(key) ?? null;
    } catch {
      return memory.get(key) ?? null;
    }
  },
  async set(key: string, value: string): Promise<void> {
    memory.set(key, value);
    try {
      if (Platform.OS === "web") web()?.setItem(key, value);
      else await SecureStore.setItemAsync(key, value);
    } catch {
      // Se queda en memoria.
    }
  },
  async remove(key: string): Promise<void> {
    memory.delete(key);
    try {
      if (Platform.OS === "web") web()?.removeItem(key);
      else await SecureStore.deleteItemAsync(key);
    } catch {
      // Nada que borrar.
    }
  },
};
