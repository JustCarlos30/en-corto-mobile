import { describe, expect, it } from "vitest";
import type { PushRoute } from "./notifications";
import { createPushController, type NotificationLike } from "./push-controller";

function notification(id: string, data: unknown, title = "En Corto") {
  return {
    request: { identifier: id, content: { title, body: "cuerpo", data } },
  } satisfies NotificationLike;
}

function setup() {
  const routes: PushRoute[] = [];
  const timers: (() => void)[] = [];
  const push = createPushController({
    navigate: (r) => routes.push(r),
    setTimer: (fn) => timers.push(fn),
    clearTimer: () => {},
  });
  return { push, routes, timers };
}

describe("tocar un aviso", () => {
  it.each([
    [
      { type: "payment.verified", chargeId: "c-9" },
      { pathname: "/cobro/[id]", params: { id: "c-9" } },
    ],
    [
      { type: "plan.created", planId: "plan-3" },
      { pathname: "/planes", params: { plan: "plan-3" } },
    ],
    [
      { type: "chat.message", messageId: "m1" },
      { pathname: "/chat", params: { message: "m1" } },
    ],
  ])("%o navega a su pantalla", (data, route) => {
    const { push, routes } = setup();
    push.setReady(true);
    expect(
      push.handleResponse({ notification: notification("n1", data) }),
    ).toBe(true);
    expect(routes).toEqual([route]);
  });

  it("arranque en frío: espera a la sesión y navega una sola vez", () => {
    const { push, routes } = setup();
    const tap = {
      notification: notification("n1", {
        type: "plan.created",
        planId: "plan-1",
      }),
    };
    // getLastNotificationResponse y el listener entregan el mismo toque.
    push.handleResponse(tap);
    push.handleResponse(tap);
    expect(routes).toEqual([]);
    expect(push.getPending()).toEqual({
      pathname: "/planes",
      params: { plan: "plan-1" },
    });
    push.setReady(true);
    expect(routes).toEqual([
      { pathname: "/planes", params: { plan: "plan-1" } },
    ]);
    push.setReady(false);
    push.setReady(true);
    expect(routes).toHaveLength(1);
  });

  it("un aviso sin PushData válido no navega", () => {
    const { push, routes } = setup();
    push.setReady(true);
    expect(
      push.handleResponse({ notification: notification("n1", { foo: 1 }) }),
    ).toBe(false);
    expect(push.handleResponse(null)).toBe(false);
    expect(routes).toEqual([]);
  });
});

describe("con la app abierta", () => {
  it("muestra el banner propio y tocarlo navega", () => {
    const { push, routes } = setup();
    push.setReady(true);
    let changes = 0;
    push.subscribe(() => changes++);
    push.handleForeground(
      notification(
        "n2",
        { type: "payment.verified", chargeId: "c-1" },
        "¡Ya cayó!",
      ),
    );
    expect(push.getBanner()).toMatchObject({
      title: "¡Ya cayó!",
      body: "cuerpo",
      action: "Ver cobro",
    });
    push.openBanner();
    expect(push.getBanner()).toBeNull();
    expect(routes).toEqual([
      { pathname: "/cobro/[id]", params: { id: "c-1" } },
    ]);
    expect(changes).toBe(2);
    // El toque del mismo aviso en la lista del sistema no repite la navegación.
    push.handleResponse({
      notification: notification("n2", {
        type: "payment.verified",
        chargeId: "c-1",
      }),
    });
    expect(routes).toHaveLength(1);
  });

  it("el banner se va solo", () => {
    const { push, timers } = setup();
    push.setReady(true);
    push.handleForeground(notification("n3", { type: "chat.message" }));
    expect(push.getBanner()?.action).toBe("Abrir chat");
    timers.at(-1)?.();
    expect(push.getBanner()).toBeNull();
  });

  it("decidir el plan quita su banner «por aprobar», no el de otro plan", () => {
    const { push } = setup();
    push.setReady(true);
    push.handleForeground(
      notification("n4", { type: "plan.created", planId: "plan-1" }),
    );
    push.dismissPlan("plan-2");
    expect(push.getBanner()).not.toBeNull();
    push.dismissPlan("plan-1");
    expect(push.getBanner()).toBeNull();
  });

  it("sin sesión de operadora no muestra banner", () => {
    const { push } = setup();
    expect(
      push.handleForeground(
        notification("n4", { type: "plan.created", planId: "p" }),
      ),
    ).toBe(false);
    expect(push.getBanner()).toBeNull();
  });

  it("cerrar sesión quita el banner", () => {
    const { push } = setup();
    push.setReady(true);
    push.handleForeground(
      notification("n5", { type: "plan.created", planId: "p" }),
    );
    expect(push.getBanner()?.action).toBe("Revisar plan");
    push.setReady(false);
    expect(push.getBanner()).toBeNull();
  });
});

describe("con el chat a la vista", () => {
  it("un chat.message no abre banner, pero otros avisos sí", () => {
    let open = true;
    const push = createPushController({
      navigate: () => {},
      isChatOpen: () => open,
      setTimer: () => 0,
      clearTimer: () => {},
    });
    push.setReady(true);
    expect(
      push.handleForeground(notification("c1", { type: "chat.message" })),
    ).toBe(false);
    expect(push.getBanner()).toBeNull();
    push.handleForeground(
      notification("c2", { type: "payment.verified", chargeId: "c-1" }),
    );
    expect(push.getBanner()?.action).toBe("Ver cobro");
    push.dismiss();
    open = false;
    push.handleForeground(notification("c3", { type: "chat.message" }));
    expect(push.getBanner()?.action).toBe("Abrir chat");
  });
});

describe("«¡Ya cayó!» al tocar un aviso de pago", () => {
  function withPayments() {
    const routes: PushRoute[] = [];
    const paid: string[] = [];
    const push = createPushController({
      navigate: (r) => routes.push(r),
      onPayment: (id) => paid.push(id),
      setTimer: () => 0,
      clearTimer: () => {},
    });
    return { push, routes, paid };
  }
  const pay = { type: "payment.verified", chargeId: "c-9" };

  it("avisa y navega al cobro", () => {
    const { push, routes, paid } = withPayments();
    push.setReady(true);
    push.handleResponse({ notification: notification("n1", pay) });
    expect(paid).toEqual(["c-9"]);
    expect(routes).toHaveLength(1);
  });

  it("arranque en frío: espera a la sesión y avisa una sola vez", () => {
    const { push, paid } = withPayments();
    const tap = { notification: notification("n1", pay) };
    push.handleResponse(tap);
    push.handleResponse(tap);
    expect(paid).toEqual([]);
    push.setReady(true);
    expect(paid).toEqual(["c-9"]);
    push.setReady(false);
    push.setReady(true);
    expect(paid).toEqual(["c-9"]);
  });

  it("otros avisos no disparan el momento", () => {
    const { push, paid } = withPayments();
    push.setReady(true);
    push.handleResponse({
      notification: notification("n2", { type: "plan.created", planId: "p1" }),
    });
    expect(paid).toEqual([]);
  });

  it("tocar el banner de la app también avisa", () => {
    const { push, paid } = withPayments();
    push.setReady(true);
    push.handleForeground(notification("n3", pay));
    push.openBanner();
    expect(paid).toEqual(["c-9"]);
  });
});

describe("avisos de pacientes", () => {
  const alert = {
    type: "patient.alert",
    chargeId: "c-1",
    kind: "payment_sent",
  };

  it("con la app abierta: banner, «Ver aviso» y lo suma a Avisos", () => {
    const seen: string[] = [];
    const routes: PushRoute[] = [];
    const push = createPushController({
      navigate: (r) => routes.push(r),
      onAlert: (d, key) => seen.push(`${d.chargeId}:${key}`),
      setTimer: () => 0,
      clearTimer: () => {},
    });
    push.setReady(true);
    expect(push.handleForeground(notification("n1", alert))).toBe(true);
    expect(push.getBanner()?.action).toBe("Ver aviso");
    expect(seen).toEqual(["c-1:n1"]);
    push.openBanner();
    expect(routes).toEqual([
      { pathname: "/cobro/[id]", params: { id: "c-1" } },
    ]);
  });

  it("tocar el aviso con la app cerrada también lo suma", () => {
    const seen: string[] = [];
    const push = createPushController({
      navigate: () => {},
      onAlert: (_d, key) => seen.push(key),
    });
    push.handleResponse({ notification: notification("n2", alert) });
    expect(seen).toEqual(["n2"]);
  });

  it("un kind nuevo del backend no rompe nada", () => {
    const { push } = setup();
    push.setReady(true);
    expect(
      push.handleForeground(
        notification("n3", { ...alert, kind: "algo_nuevo" }),
      ),
    ).toBe(true);
  });
});
