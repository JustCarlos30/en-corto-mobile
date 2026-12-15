// Alias de los esquemas del contrato (generados en schema.d.ts con `pnpm api:types`).
import type { components, paths } from "./schema";

type S = components["schemas"];

export type { paths };
export type ApiErrorBody = S["Error"];
export type ErrorCode = S["Error"]["error"]["code"];
export type TokenPair = S["TokenPair"];
export type Scope = TokenPair["scope"];
export type Session = S["Session"];
export type SignupInput = S["SignupInput"];
export type SignupDraft = S["SignupDraft"];
export type Me = S["Me"];
export type ClientChannel = NonNullable<Me["clientChannel"]>;
export type BankInfo = NonNullable<Me["bank"]>;
export type BankStatus = BankInfo["status"];
export type PushData = S["PushData"];
export type PushType = PushData["type"];
export type PaymentStatus = S["PaymentStatus"];
export type Charge = S["Charge"];
export type Payment = S["Payment"];
export type Plan = S["Plan"];
export type PlanStep = S["PlanStep"];
export type PlanResult = S["PlanResult"];
export type ChatMessage = S["ChatMessage"];
export type Patient = S["Patient"];
export type PatientInput = S["PatientInput"];
export type PatientDetail = Patient & {
  charges: Charge[];
  stats: { verifiedPayments?: number; missed?: number };
};
export type MemoryFact = S["MemoryFact"];
export type Connection = S["Connection"];
export type Device = S["Device"];
export type NotificationPreferences = S["NotificationPreferences"];
export type PatientAlertKind = S["PatientAlertKind"];
export type AppEvent = S["AppEvent"];
export type AppEventType = AppEvent["type"];
export type Page<T> = { items: T[]; nextCursor: string | null };
