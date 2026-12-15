import { describe, expect, it } from "vitest";
import { type AltaBackState, altaBack, introBack } from "./hardware-back";
import { previousScreen, type Screen } from "./signup-steps";

const base: AltaBackState = {
  screen: "clabe",
  fromReview: false,
  loading: false,
  busy: false,
  loadError: false,
};

describe("atrás del sistema en el alta", () => {
  it("va al paso anterior, igual que la flecha de la pantalla", () => {
    const all: Screen[] = [
      "name",
      "kind",
      "clinic",
      "price",
      "deposit",
      "clabe",
      "holder",
      "review",
    ];
    for (const screen of all) {
      for (const fromReview of [false, true]) {
        const d = altaBack({ ...base, screen, fromReview });
        const prev = previousScreen(screen, fromReview);
        expect(d).toEqual(
          prev ? { kind: "goto", to: prev, back: true } : { kind: "default" },
        );
      }
    }
  });

  it("en «Revisa y activa» vuelve al titular y se puede seguir hacia atrás", () => {
    expect(altaBack({ ...base, screen: "review" })).toEqual({
      kind: "goto",
      to: "holder",
      back: true,
    });
    expect(altaBack({ ...base, screen: "holder" })).toEqual({
      kind: "goto",
      to: "clabe",
      back: true,
    });
  });

  it("el anticipo queda entre el precio y la CLABE", () => {
    expect(altaBack({ ...base, screen: "clabe" })).toEqual({
      kind: "goto",
      to: "deposit",
      back: true,
    });
    expect(altaBack({ ...base, screen: "deposit" })).toEqual({
      kind: "goto",
      to: "price",
      back: true,
    });
    expect(altaBack({ ...base, screen: "deposit", fromReview: true })).toEqual({
      kind: "goto",
      to: "review",
      back: true,
    });
  });

  it("desde un «Cambiar» de la revisión vuelve a la revisión", () => {
    expect(altaBack({ ...base, screen: "price", fromReview: true })).toEqual({
      kind: "goto",
      to: "review",
      back: true,
    });
  });

  it("en el primer paso no atrapa: el sistema sale de la app", () => {
    expect(altaBack({ ...base, screen: "name" })).toEqual({ kind: "default" });
  });

  it("mientras manda el alta o lee el borrador, no navega ni sale", () => {
    expect(altaBack({ ...base, screen: "review", busy: true })).toEqual({
      kind: "consume",
    });
    expect(altaBack({ ...base, screen: "name", loading: true })).toEqual({
      kind: "consume",
    });
  });

  it("si el borrador no cargó, no atrapa", () => {
    expect(altaBack({ ...base, screen: "name", loadError: true })).toEqual({
      kind: "default",
    });
  });
});

describe("atrás del sistema en la presentación", () => {
  it("de la N a la N−1; en la primera, el sistema", () => {
    expect(introBack(3)).toEqual({ kind: "goto", to: 2, back: true });
    expect(introBack(1)).toEqual({ kind: "goto", to: 0, back: true });
    expect(introBack(0)).toEqual({ kind: "default" });
  });
});
