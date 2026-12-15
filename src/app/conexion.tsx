// `encorto://conexion` es la vuelta de Google. La autorización se canjea en
// `useCalendarConnect` (WebBrowser.openAuthSessionAsync recibe esa URL); si el
// sistema abre también esta ruta, no hay nada que mostrar: se vuelve a Conectores.
import { Redirect } from "expo-router";

export default function Conexion() {
  return <Redirect href="/conectores" />;
}
