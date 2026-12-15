// Íconos de la interfaz. Fuente: assets/icons/*.svg (trazo de 1.6 en 24 × 24);
// scripts/brand.sh los pasa a PNG blancos y aquí se tiñen con el color del
// tema. Sin librería de íconos: son pocos y propios.
import { Image, type ImageStyle, type StyleProp } from "react-native";
import { colors } from "../theme/tokens";

const SOURCES = {
  volver: require("../../assets/icons/volver.png"),
  "chevron-izq": require("../../assets/icons/chevron-izq.png"),
  palomita: require("../../assets/icons/palomita.png"),
  agenda: require("../../assets/icons/agenda.png"),
  ajustes: require("../../assets/icons/ajustes.png"),
  alma: require("../../assets/icons/alma.png"),
  apariencia: require("../../assets/icons/apariencia.png"),
  aprobar: require("../../assets/icons/aprobar.png"),
  avisos: require("../../assets/icons/avisos.png"),
  banco: require("../../assets/icons/banco.png"),
  candado: require("../../assets/icons/candado.png"),
  cerrar: require("../../assets/icons/cerrar.png"),
  chat: require("../../assets/icons/chat.png"),
  chevron: require("../../assets/icons/chevron.png"),
  cobros: require("../../assets/icons/cobros.png"),
  conectores: require("../../assets/icons/conectores.png"),
  contenido: require("../../assets/icons/contenido.png"),
  corazon: require("../../assets/icons/corazon.png"),
  drive: require("../../assets/icons/drive.png"),
  enviar: require("../../assets/icons/enviar.png"),
  equipo: require("../../assets/icons/equipo.png"),
  feed: require("../../assets/icons/feed.png"),
  finanzas: require("../../assets/icons/finanzas.png"),
  gmail: require("../../assets/icons/gmail.png"),
  gracias: require("../../assets/icons/gracias.png"),
  hecho: require("../../assets/icons/hecho.png"),
  historial: require("../../assets/icons/historial.png"),
  mas: require("../../assets/icons/mas.png"),
  memoria: require("../../assets/icons/memoria.png"),
  menu: require("../../assets/icons/menu.png"),
  microfono: require("../../assets/icons/microfono.png"),
  pacientes: require("../../assets/icons/pacientes.png"),
  perfil: require("../../assets/icons/perfil.png"),
  pulgar: require("../../assets/icons/pulgar.png"),
  reintentar: require("../../assets/icons/reintentar.png"),
  risa: require("../../assets/icons/risa.png"),
  salir: require("../../assets/icons/salir.png"),
  whatsapp: require("../../assets/icons/whatsapp.png"),
} as const;

export type IconName = keyof typeof SOURCES;

export function Icon({
  name,
  size = 24,
  color,
  style,
}: {
  name: IconName;
  size?: number;
  color?: string;
  style?: StyleProp<ImageStyle>;
}) {
  return (
    <Image
      source={SOURCES[name]}
      accessibilityElementsHidden
      importantForAccessibility="no"
      style={[
        { width: size, height: size, tintColor: color ?? colors.ink },
        style,
      ]}
    />
  );
}
