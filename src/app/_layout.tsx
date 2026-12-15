import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { usePush } from "../push";
import { AuthProvider, useAuth } from "../state/auth";
import { EventsProvider } from "../state/events";
import { colors } from "../theme/tokens";
import { AlertsCollector } from "../ui/AlertsCollector";
import { BackButton } from "../ui/BackButton";
import { FONT_FILES } from "../ui/fonts";
import { Loading } from "../ui/kit";
import { PushBanner } from "../ui/PushBanner";
import { YaCayo } from "../ui/YaCayo";

const header = {
  headerStyle: { backgroundColor: colors.bg },
  headerTintColor: colors.ink,
  headerShadowVisible: false,
  headerBackVisible: false,
  headerLeft: (p: { canGoBack?: boolean }) => (
    <BackButton canGoBack={p.canGoBack} />
  ),
  contentStyle: { backgroundColor: colors.bg },
};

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

  return (
    <EventsProvider enabled={operator}>
      <Stack screenOptions={{ ...header, headerShown: false }}>
        <Stack.Protected guard={status === "anonymous"}>
          <Stack.Screen name="login" />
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

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <Routes />
        <StatusBar style="light" />
      </AuthProvider>
    </SafeAreaProvider>
  );
}
