import { describe, expect, it } from "vitest";
import {
  CANCELLABLE,
  canCancel,
  cancelQuestion,
  codiAlreadySent,
} from "./cancel-charge";
import { charge } from "./fixtures.test-util";

describe("cancelar un cobro", () => {
  it("solo se ofrece en los estados sin pagar", () => {
    for (const status of CANCELLABLE)
      expect(canCancel(charge("c", { status }))).toBe(true);
    for (const status of ["verified", "cancelled", "sending"] as const)
      expect(canCancel(charge("c", { status }))).toBe(false);
  });

  it("avisa del CoDi ya enviado solo cuando existe", () => {
    for (const status of ["pending", "unknown", "expired"] as const) {
      expect(codiAlreadySent(charge("c", { status }))).toBe(true);
      expect(cancelQuestion("$550.00", "Ana", charge("c", { status }))).toMatch(
        /no se puede retirar de su banco.*nunca se cobra dos veces/,
      );
    }
    for (const status of ["draft", "offered", "rejected"] as const)
      expect(
        cancelQuestion("$550.00", "Ana", charge("c", { status })),
      ).not.toMatch(/retirar/);
  });
});
