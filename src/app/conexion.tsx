// `encorto://conexion` es la vuelta de Google. La autorización se canjea en
// `useCalendarConnect` (WebBrowser.openAuthSessionAsync recibe esa URL); si el
// sistema abre también esta ruta (Android, o una recarga en web), no hay nada
// que mostrar: se vuelve a donde se empezó. Recién dada de alta es «Conecta tus
// herramientas» (la bienvenida sigue pendiente); si no, Conectores.
import { Redirect } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useState } from "react";
import { connectReturnRoute } from "../lib/welcome";
import { onboarding, useOnboardingPending } from "../state/onboarding";

// En web, si esta ruta se abrió en la ventana de autorización, le pasa la URL
// a la que la abrió y se cierra. En nativo no hace nada.
WebBrowser.maybeCompleteAuthSession();

export default function Conexion() {
  const pending = useOnboardingPending();
  // Si la app arrancó por esta dirección, la marca aún no se ha leído.
  const [checked, setChecked] = useState(pending);
  useEffect(() => {
    if (!checked) void onboarding.load().finally(() => setChecked(true));
  }, [checked]);
  if (!checked) return null;
  return <Redirect href={connectReturnRoute(pending)} />;
}
