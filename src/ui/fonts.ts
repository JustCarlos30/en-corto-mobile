// Archivos de las tipografías, empacados con la app (no se bajan en uso).
// Se piden uno por uno para que el bundle no cargue todos los pesos.
import type { FontFamily } from "../lib/fonts";

export const FONT_FILES: Record<FontFamily, number> = {
  BricolageGrotesque_700Bold: require("@expo-google-fonts/bricolage-grotesque/700Bold/BricolageGrotesque_700Bold.ttf"),
  BricolageGrotesque_800ExtraBold: require("@expo-google-fonts/bricolage-grotesque/800ExtraBold/BricolageGrotesque_800ExtraBold.ttf"),
  HankenGrotesk_400Regular: require("@expo-google-fonts/hanken-grotesk/400Regular/HankenGrotesk_400Regular.ttf"),
  HankenGrotesk_500Medium: require("@expo-google-fonts/hanken-grotesk/500Medium/HankenGrotesk_500Medium.ttf"),
  HankenGrotesk_600SemiBold: require("@expo-google-fonts/hanken-grotesk/600SemiBold/HankenGrotesk_600SemiBold.ttf"),
};
