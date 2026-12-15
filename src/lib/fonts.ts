// Las tipografías de la landing: Bricolage Grotesque para títulos y cifras
// grandes, Hanken Grotesk para el resto. Aquí solo se decide cuál usar según el
// peso y el tamaño que pide cada estilo; los archivos se cargan en ui/fonts.ts.
export type FontFamily =
  | "BricolageGrotesque_700Bold"
  | "BricolageGrotesque_800ExtraBold"
  | "HankenGrotesk_400Regular"
  | "HankenGrotesk_500Medium"
  | "HankenGrotesk_600SemiBold";

/** Tamaño desde el que un texto en negritas se trata como título. */
export const DISPLAY_FROM = 22;

export function familyFor(
  weight: string | number | undefined,
  size: number | undefined,
): FontFamily {
  const w =
    weight === "bold" ? 700 : weight === "normal" ? 400 : Number(weight);
  const bold = Number.isFinite(w) && w >= 600;
  const big = (size ?? 0) >= DISPLAY_FROM;
  if (bold && big)
    return (size ?? 0) >= 34
      ? "BricolageGrotesque_800ExtraBold"
      : "BricolageGrotesque_700Bold";
  if (bold) return "HankenGrotesk_600SemiBold";
  if (Number.isFinite(w) && w >= 500) return "HankenGrotesk_500Medium";
  return "HankenGrotesk_400Regular";
}
