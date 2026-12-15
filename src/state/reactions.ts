// Las reacciones de ella a los mensajes. La API todavía no las guarda: viven
// solo en este teléfono (lib/reactions.ts).
import {
  parseReactions,
  REACTIONS_KEY,
  type Reaction,
  type ReactionMap,
  toggleReaction,
} from "../lib/reactions";
import { localStore } from "./local";
import { createStore, useStore } from "./store";

const store = createStore<ReactionMap>({});
let loaded = false;

export function loadReactions() {
  if (loaded) return;
  loaded = true;
  void localStore.get(REACTIONS_KEY).then((raw) => {
    const saved = parseReactions(raw);
    store.set((p) => ({ ...saved, ...p }));
  });
}

export function react(id: string, r: Reaction) {
  store.set((p) => toggleReaction(p, id, r));
  void localStore.set(REACTIONS_KEY, JSON.stringify(store.get()));
}

export function useReactions(): ReactionMap {
  return useStore(store);
}
