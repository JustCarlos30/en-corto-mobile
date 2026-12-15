// El menú de la izquierda: abierto o cerrado (lo abre el botón del chat o el
// gesto desde el borde).
import { createStore, useStore } from "./store";

export const drawer = createStore(false);

export const openDrawer = () => drawer.set(true);
export const closeDrawer = () => drawer.set(false);

export function useDrawerOpen(): boolean {
  return useStore(drawer);
}
