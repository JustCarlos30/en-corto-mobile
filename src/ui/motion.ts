// Movimiento: respeta «reducir movimiento» del sistema y usa el driver nativo
// fuera de la web (en web no existe).
import { useEffect, useState } from "react";
import { AccessibilityInfo, Platform } from "react-native";

export const NATIVE_DRIVER = Platform.OS !== "web";

let reduced = false;
const listeners = new Set<(v: boolean) => void>();
let started = false;

function start() {
  if (started) return;
  started = true;
  void AccessibilityInfo.isReduceMotionEnabled()
    .then((v) => {
      reduced = v;
      for (const l of listeners) l(v);
    })
    .catch(() => undefined);
  AccessibilityInfo.addEventListener?.("reduceMotionChanged", (v: boolean) => {
    reduced = v;
    for (const l of listeners) l(v);
  });
}

/** true si pidió menos movimiento: las animaciones se vuelven cambios directos. */
export function useReducedMotion(): boolean {
  const [v, setV] = useState(reduced);
  useEffect(() => {
    start();
    listeners.add(setV);
    setV(reduced);
    return () => {
      listeners.delete(setV);
    };
  }, []);
  return v;
}
