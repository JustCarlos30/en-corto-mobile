// Junta los `patient.alert` que llegan por /events en la lista de «Avisos» de
// la sesión. No pinta nada.
import { alerts } from "../state/alerts";
import { useAppEvents } from "../state/events";

export function AlertsCollector() {
  useAppEvents(["patient.alert"], (e) => {
    if (e.type !== "patient.alert" || !("kind" in e.data)) return;
    alerts.add({
      id: e.id,
      at: e.at,
      chargeId: e.data.chargeId,
      kind: e.data.kind,
      planId: e.data.planId,
      alias: "alias" in e.data ? e.data.alias : undefined,
      appointmentAt:
        "appointmentAt" in e.data ? e.data.appointmentAt : undefined,
    });
  });
  return null;
}
