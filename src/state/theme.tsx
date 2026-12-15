// Tema de la app (Apariencia). La preferencia se guarda en el teléfono (llavero
// en nativo, localStorage en web); no viaja al backend. Al cambiar la paleta se
// vuelve a montar el árbol para que ningún estilo se quede con el color viejo.
import * as SecureStore from "expo-secure-store";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { Platform, useColorScheme, View } from "react-native";
import {
  DEFAULT_THEME_PREF,
  parseThemePref,
  resolveScheme,
  type ThemePref,
} from "../lib/theme";
import { applyScheme, colors, type Scheme } from "../theme/tokens";

const KEY = "en-corto.tema";

const store = {
  async get(): Promise<string | null> {
    try {
      if (Platform.OS === "web") return globalThis.localStorage?.getItem(KEY);
      return await SecureStore.getItemAsync(KEY);
    } catch {
      return null;
    }
  },
  async set(v: string): Promise<void> {
    try {
      if (Platform.OS === "web") globalThis.localStorage?.setItem(KEY, v);
      else await SecureStore.setItemAsync(KEY, v);
    } catch {
      // Sin dónde guardar: vale para esta sesión.
    }
  },
};

interface ThemeValue {
  pref: ThemePref;
  scheme: Scheme;
  setPref(p: ThemePref): void;
}

const ThemeContext = createContext<ThemeValue | null>(null);

export function ThemeProvider({
  children,
  force,
}: {
  children: ReactNode;
  /** Pantallas que se pintan siempre con una paleta (la entrada). */
  force?: Scheme;
}) {
  const system = useColorScheme();
  const [pref, setPrefState] = useState<ThemePref>(DEFAULT_THEME_PREF);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    void store.get().then((raw) => {
      setPrefState(parseThemePref(raw));
      setReady(true);
    });
  }, []);

  const setPref = useCallback((p: ThemePref) => {
    setPrefState(p);
    void store.set(p);
  }, []);

  const scheme = force ?? resolveScheme(pref, system);
  // Se aplica al pintar, antes que los hijos: así leen ya la paleta nueva.
  applyScheme(scheme);

  const value = useMemo(
    () => ({ pref, scheme, setPref }),
    [pref, scheme, setPref],
  );
  if (!ready) return <View style={{ flex: 1, backgroundColor: colors.bg }} />;
  return (
    <ThemeContext.Provider value={value}>
      <View key={scheme} style={{ flex: 1, backgroundColor: colors.bg }}>
        {children}
      </View>
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeValue {
  const v = useContext(ThemeContext);
  if (!v) throw new Error("useTheme fuera de ThemeProvider");
  return v;
}
