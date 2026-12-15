// El giro del negocio para las palabras de la app (lib/business.ts). Se elige en
// el alta; se guarda en el teléfono y en `specialty` del perfil, así que en otro
// teléfono se recupera de GET /me.
import { api } from "../api/client";
import { call } from "../api/errors";
import {
  BUSINESS_KEY,
  type BusinessKind,
  isBusinessKind,
  kindFromSpecialty,
  type Vocab,
  vocab,
} from "../lib/business";
import { localStore } from "./local";
import { createStore, useStore } from "./store";

const store = createStore<BusinessKind | null>(null);
let loading: Promise<void> | null = null;

export function setBusinessKind(kind: BusinessKind) {
  store.set(kind);
  void localStore.set(BUSINESS_KEY, kind);
}

/** Lee el giro del teléfono o, si no está, del perfil. */
export function loadBusinessKind(): Promise<void> {
  loading ??= (async () => {
    const saved = await localStore.get(BUSINESS_KEY);
    if (isBusinessKind(saved)) {
      store.set(saved);
      return;
    }
    try {
      const me = await call(api.GET("/me"));
      const k = kindFromSpecialty(me.profile?.specialty);
      if (k) setBusinessKind(k);
    } catch {
      // Sin perfil a la mano: palabras neutras.
    }
  })();
  return loading;
}

export function useVocab(): Vocab {
  return vocab(useStore(store));
}
