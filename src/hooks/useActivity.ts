// Lo que la app necesita para el Feed, Finanzas y el historial del equipo,
// pedido a la API de siempre (/payments, /charges, /plans) y al día con los
// eventos en vivo. `from` es el primer día (AAAA-MM-DD, México) que interesa.
import { api } from "../api/client";
import { call } from "../api/errors";
import type { Charge, Payment, Plan } from "../api/types";
import { collectPages } from "../lib/paging";
import { useAppEvents } from "../state/events";
import { useApi } from "./useApi";

export interface Activity {
  payments: Payment[];
  charges: Charge[];
  plans: Plan[];
  /** false si hubo más de lo que se cargó (se dice en pantalla). */
  complete: boolean;
}

export function useActivity(opts: { from?: string; plans?: boolean }) {
  const { from, plans = true } = opts;
  const state = useApi<Activity>(async () => {
    const q = from ? { from } : {};
    const [payments, charges, planList] = await Promise.all([
      collectPages((cursor) =>
        call(
          api.GET("/payments", {
            params: { query: { ...q, cursor, limit: 200 } },
          }),
        ),
      ),
      collectPages((cursor) =>
        call(
          api.GET("/charges", {
            params: { query: { ...q, cursor, limit: 200 } },
          }),
        ),
      ),
      plans
        ? collectPages(
            (cursor) =>
              call(
                api.GET("/plans", {
                  params: { query: { cursor, limit: 100 } },
                }),
              ),
            200,
          )
        : Promise.resolve({ items: [] as Plan[], complete: true }),
    ]);
    return {
      payments: payments.items,
      charges: charges.items,
      plans: planList.items,
      complete: payments.complete && charges.complete && planList.complete,
    };
  }, [from, plans]);

  useAppEvents(
    ["payment.verified", "charge.updated", "plan.created", "plan.updated"],
    () => void state.reload({ silent: true }),
  );
  return state;
}
