import { describe, expect, it } from "vitest";
import { type PushFacts, resolvePushStatus } from "./push-status";

const ok: PushFacts = {
  supported: true,
  mock: false,
  granted: true,
  projectId: "p",
  registered: true,
};
const state = (patch: Partial<PushFacts>) =>
  resolvePushStatus({ ...ok, ...patch }).state;

describe("resolvePushStatus", () => {
  it("activado cuando hay permiso, proyecto y registro", () => {
    const s = resolvePushStatus(ok);
    expect(s.state).toBe("active");
    expect(s.label).toBe("Avisos en este teléfono: activados");
  });
  it("sin permiso", () => {
    const s = resolvePushStatus({ ...ok, granted: false, registered: false });
    expect(s.state).toBe("denied");
    expect(s.label).toBe("Avisos en este teléfono: sin permiso");
  });
  it("sin projectId no es silencioso", () => {
    const s = resolvePushStatus({
      ...ok,
      projectId: undefined,
      registered: false,
    });
    expect(s.state).toBe("unavailable");
    expect(s.label).toContain("no disponible en esta instalación");
    expect(s.detail).toContain("EAS");
  });
  it("web, emulador y demo no están disponibles", () => {
    expect(state({ supported: false })).toBe("unavailable");
    expect(state({ mock: true, registered: false })).toBe("unavailable");
  });
  it("el permiso denegado gana sobre el modo demo", () => {
    expect(state({ granted: false, mock: true })).toBe("denied");
  });
  it("falla al registrar: muestra el motivo", () => {
    const s = resolvePushStatus({
      ...ok,
      registered: false,
      failure: "No disponible por ahora.",
    });
    expect(s.state).toBe("unavailable");
    expect(s.detail).toBe("No disponible por ahora.");
  });
});
