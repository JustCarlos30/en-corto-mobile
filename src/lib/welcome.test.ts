import { describe, expect, it } from "vitest";
import {
  connectReturnRoute,
  createWelcome,
  type KeyValueStore,
  welcomePhaseKey,
} from "./welcome";

function memoryStore(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    get: async (k) => data.get(k) ?? null,
    set: async (k, v) => {
      data.set(k, v);
    },
    remove: async (k) => {
      data.delete(k);
    },
  };
}

describe("bienvenida una sola vez por cuenta", () => {
  it("se ofrece tras el alta y se apaga al verla", async () => {
    const w = createWelcome(memoryStore());
    await w.offer("op_1");
    expect(w.pending()).toBe("op_1");
    await w.finish();
    expect(w.pending()).toBeNull();
  });

  it("la marca sobrevive a cerrar la app (no vive solo en memoria)", async () => {
    const store = memoryStore();
    await createWelcome(store).offer("op_1");
    const again = createWelcome(store);
    expect(again.pending()).toBeNull();
    await again.load();
    expect(again.pending()).toBe("op_1");
    await again.finish();
    const third = createWelcome(store);
    await third.load();
    expect(third.pending()).toBeNull();
  });

  it("una cuenta que ya la vio no la vuelve a ver", async () => {
    const store = memoryStore();
    const w = createWelcome(store);
    await w.offer("op_1");
    await w.finish();
    await w.offer("op_1");
    expect(w.pending()).toBeNull();
    // Otra cuenta en el mismo teléfono sí la ve.
    await w.offer("op_2");
    expect(w.pending()).toBe("op_2");
  });

  it("avisa a quien escucha", async () => {
    const w = createWelcome(memoryStore());
    let n = 0;
    const off = w.subscribe(() => n++);
    await w.offer("op_1");
    await w.finish();
    off();
    await w.offer("op_3");
    expect(n).toBe(2);
  });
});

describe("«Conecta tus herramientas» antes de «Listo»", () => {
  it("aparece justo después de activar la cuenta", async () => {
    const w = createWelcome(memoryStore());
    await w.offer("op_1");
    expect(w.pending()).toBe("op_1");
    expect(w.phase()).toBe("herramientas");
  });

  it("«Lo hago después» o «Continuar» llevan a «Listo»", async () => {
    const w = createWelcome(memoryStore());
    await w.offer("op_1");
    await w.toListo();
    expect(w.pending()).toBe("op_1");
    expect(w.phase()).toBe("listo");
  });

  it("la fase sobrevive a cerrar la app: no se repite el paso", async () => {
    const store = memoryStore();
    const w = createWelcome(store);
    await w.offer("op_1");
    await w.toListo();
    const again = createWelcome(store);
    await again.load();
    expect(again.pending()).toBe("op_1");
    expect(again.phase()).toBe("listo");
  });

  it("si se cierra a media conexión, vuelve al paso (no a «Listo»)", async () => {
    const store = memoryStore();
    await createWelcome(store).offer("op_1");
    const again = createWelcome(store);
    await again.load();
    expect(again.phase()).toBe("herramientas");
  });

  it("se muestra una sola vez: al terminar se borra la fase", async () => {
    const store = memoryStore();
    const w = createWelcome(store);
    await w.offer("op_1");
    await w.toListo();
    await w.finish();
    expect(store.data.has(welcomePhaseKey("op_1"))).toBe(false);
    await w.offer("op_1");
    expect(w.pending()).toBeNull();
    const again = createWelcome(store);
    await again.load();
    expect(again.pending()).toBeNull();
  });

  it("avisa al cambiar de fase", async () => {
    const w = createWelcome(memoryStore());
    await w.offer("op_1");
    let n = 0;
    w.subscribe(() => n++);
    await w.toListo();
    expect(n).toBe(1);
  });
});

describe("la vuelta de Google (encorto://conexion)", () => {
  it("recién dada de alta, regresa al paso de herramientas", () => {
    expect(connectReturnRoute(true)).toBe("/bienvenida");
  });

  it("después, regresa a Conectores", () => {
    expect(connectReturnRoute(false)).toBe("/conectores");
  });
});
