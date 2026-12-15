// Pantalla con campos de texto: al abrir el teclado, el contenido sube y lo que
// se escribe queda a la vista. En Android la app va de borde a borde y la ventana
// ya no se encoge sola, así que el espacio se da aquí en los dos sistemas.
import { type ComponentRef, type ReactNode, useRef, useState } from "react";
import {
  KeyboardAvoidingView,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native";

export function KeyboardScreen({
  style,
  children,
}: {
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const box = useRef<ComponentRef<typeof View>>(null);
  // Lo que hay arriba de la pantalla (barra de estado, aviso de demo, cabecera):
  // se mide, porque el teclado se calcula contra la ventana completa.
  const [top, setTop] = useState(0);
  return (
    <View
      ref={box}
      style={style}
      collapsable={false}
      onLayout={() => box.current?.measureInWindow((_x, y) => setTop(y))}
    >
      <KeyboardAvoidingView
        style={s.fill}
        behavior="padding"
        keyboardVerticalOffset={top}
      >
        {children}
      </KeyboardAvoidingView>
    </View>
  );
}

const s = StyleSheet.create({ fill: { flex: 1 } });
