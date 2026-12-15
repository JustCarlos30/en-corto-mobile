// `Text` con la tipografía de la marca. Se usa en lugar del de react-native:
// elige la familia por el peso y el tamaño del estilo, así no hay que repetirla
// en cada pantalla. Un estilo con `fontFamily` propio se respeta.
import { Text as RNText, StyleSheet, type TextProps } from "react-native";
import { familyFor } from "../lib/fonts";

export function Text({ style, ...rest }: TextProps) {
  const flat = StyleSheet.flatten(style) ?? {};
  if (flat.fontFamily) return <RNText style={style} {...rest} />;
  return (
    <RNText
      style={[
        { fontFamily: familyFor(flat.fontWeight, flat.fontSize) },
        style,
        // El peso ya viene en el archivo de la fuente: no hay negrita falsa.
        { fontWeight: "normal" },
      ]}
      {...rest}
    />
  );
}
