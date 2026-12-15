import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { Platform, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { usePush } from "../push";
import { AuthProvider, type AuthStatus, useAuth } from "../state/auth";
import { EventsProvider } from "../state/events";
import { ThemeProvider, useTheme } from "../state/theme";
import { colors } from "../theme/tokens";
import { AlertsCollector } from "../ui/AlertsCollector";
import { BackButton } from "../ui/BackButton";
import { FONT_FILES } from "../ui/fonts";
import { Loading } from "../ui/kit";
import { PushBanner } from "../ui/PushBanner";
import { YaCayo } from "../ui/YaCayo";

// Se arma al pintar: los colores dependen del tema.
const header = () => ({
  headerStyle: { backgroundColor: colors.bg },
  headerTintColor: colors.ink,
  headerShadowVisible: false,
  headerBackVisible: false,
  headerLeft: (p: { canGoBack?: boolean }) => (
    <BackButton canGoBack={p.canGoBack} />
  ),
  contentStyle: { backgroundColor: colors.bg },
});

// Pantallas que traen su propio título grande: el encabezado solo da la flecha.
const plain = { headerShown: true, title: "" };

function Routes() {
  const { status } = useAuth();
  // Las tipografías van empacadas; si por algo no cargan se usa la del sistema.
  const [fontsReady, fontError] = useFonts(FONT_FILES);
  const operator = status === "operator";
  usePush(operator);

  if (status === "booting" || !(fontsReady || fontError)) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: colors.bg,
          justifyContent: "center",
        }}
      >
        <Loading label="Abriendo En Corto…" />
      </View>
    );
  }

  // La entrada se queda en oscuro (es la cara de la marca y otra persona la
  // está rehaciendo); lo demás sigue la Apariencia elegida.
  return (
    <ThemeProvider force={status === "anonymous" ? "dark" : undefined}>
      <AppStack status={status} />
      <ThemedStatusBar />
      <WebSurfaces />
    </ThemeProvider>
  );
}

// Dentro del ThemeProvider: así el encabezado y las pantallas leen la paleta ya
// aplicada (si se armaran en Routes, saldrían con la anterior).
function AppStack({ status }: { status: AuthStatus }) {
  const operator = status === "operator";
  return (
    <EventsProvider enabled={operator}>
      <Stack screenOptions={{ ...header(), headerShown: false }}>
        <Stack.Protected guard={status === "anonymous"}>
          <Stack.Screen name="login" />
          <Stack.Screen name="intro" options={{ animation: "fade" }} />
        </Stack.Protected>
        <Stack.Protected guard={status === "signup"}>
          <Stack.Screen name="alta" />
        </Stack.Protected>
        <Stack.Protected guard={operator}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen
            name="cobro/[id]"
            options={{ headerShown: true, title: "Cobro" }}
          />
          <Stack.Screen
            name="paciente/[id]"
            options={{ headerShown: true, title: "Paciente" }}
          />
          <Stack.Screen
            name="paciente/nuevo"
            options={{ headerShown: true, title: "Nuevo paciente" }}
          />
          <Stack.Screen
            name="accion"
            options={{ headerShown: true, title: "Acción" }}
          />
          <Stack.Screen
            name="perfil"
            options={{ headerShown: true, title: "Tu perfil" }}
          />
          <Stack.Screen name="bienvenida" />
          <Stack.Screen name="conexion" />
          <Stack.Screen
            name="avisos"
            options={{ headerShown: true, title: "Avisos" }}
          />
          <Stack.Screen
            name="alma"
            options={{ headerShown: true, title: "El alma de tu equipo" }}
          />
          <Stack.Screen
            name="equipo"
            options={{ headerShown: true, title: "Tu equipo" }}
          />
          <Stack.Screen name="agenda" options={plain} />
          <Stack.Screen name="planes" options={plain} />
          <Stack.Screen name="cobros" options={plain} />
          <Stack.Screen name="pacientes" options={plain} />
          <Stack.Screen name="ajustes" options={plain} />
          <Stack.Screen name="historial" options={plain} />
          <Stack.Screen name="conectores" options={plain} />
          <Stack.Screen name="apariencia" options={plain} />
        </Stack.Protected>
      </Stack>
      {operator ? (
        <>
          <AlertsCollector />
          <PushBanner />
          <YaCayo />
        </>
      ) : null}
    </EventsProvider>
  );
}

function ThemedStatusBar() {
  const { scheme } = useTheme();
  return <StatusBar style={scheme === "dark" ? "light" : "dark"} />;
}

/**
 * En web: foco visible con teclado, selección y cursor con la paleta. En
 * nativo no hace nada (el sistema ya los pinta).
 */
function WebSurfaces() {
  const { scheme } = useTheme();
  // biome-ignore lint/correctness/useExhaustiveDependencies: `colors` cambia con `scheme`.
  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    const id = "en-corto-surfaces";
    let el = document.getElementById(id) as HTMLStyleElement | null;
    if (!el) {
      el = document.createElement("style");
      el.id = id;
      document.head.appendChild(el);
    }
    el.textContent = `
:focus-visible { outline: 2px solid ${colors.accentText} !important; outline-offset: 2px !important; }
input:focus-visible, textarea:focus-visible { outline-offset: 0 !important; }
[data-focus="box"]:focus-visible { outline: none !important; }
::selection { background: ${colors.accent}; color: ${colors.accentInk}; }
input, textarea { caret-color: ${colors.accentText}; }
`;
  }, [scheme]);
  return null;
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <Routes />
      </AuthProvider>
    </SafeAreaProvider>
  );
}
