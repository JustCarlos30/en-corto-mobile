// «/» abre el chat con tu equipo: es la casa de la app.
import { Redirect } from "expo-router";

export default function Inicio() {
  return <Redirect href="/chat" />;
}
