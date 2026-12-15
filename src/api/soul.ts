// «El alma del equipo»: cómo trabaja y habla el equipo de la profesional.
//
// OJO: estos tipos NO vienen de openapi/openapi.yaml ni de schema.d.ts. Se
// declaran a mano contra el contrato acordado con el servidor
// (GET/PUT /v1/soul) mientras el endpoint no está en el OpenAPI publicado.
// Al regenerar los tipos (`pnpm api:types`) borra `SoulPaths`, `Soul` y
// `SoulInput` de aquí, reexporta los de `./types` y quita `& SoulPaths` de
// client.ts.
import { ApiError } from "./errors";

export type SoulVoice = "cercana" | "formal" | "directa";
export type SoulTreatment = "tu" | "usted";

export interface SoulInput {
  voice: SoulVoice;
  /** Cómo le habla al paciente. */
  treatment: SoulTreatment;
  /** Cómo se presenta el consultorio ante el paciente (máx. 160). */
  introduction: string;
  /** Reglas de trabajo, una por línea (máx. 600). */
  rules: string;
}

/** `updatedAt: null` = nunca guardada: vienen los valores por omisión. */
export type Soul = SoulInput & { updatedAt: string | null };

type Json<T> = {
  headers: { [name: string]: unknown };
  content: { "application/json": T };
};

/** Forma de `paths` (openapi-typescript) para el cliente tipado. */
export interface SoulPaths {
  "/soul": {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get: {
      parameters: {
        query?: never;
        header?: never;
        path?: never;
        cookie?: never;
      };
      requestBody?: never;
      responses: { 200: Json<Soul> };
    };
    put: {
      parameters: {
        query?: never;
        header?: never;
        path?: never;
        cookie?: never;
      };
      requestBody: { content: { "application/json": SoulInput } };
      responses: { 200: Json<Soul> };
    };
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
}

export const SOUL_LIMITS = { introduction: 160, rules: 600 } as const;

export const SOUL_DEFAULTS: SoulInput = {
  voice: "cercana",
  treatment: "tu",
  introduction: "",
  rules: "",
};

/** El servidor aún no tiene /soul (404): no es un error de quien lo usa. */
export function isSoulUnavailable(e: unknown): boolean {
  return e instanceof ApiError && e.status === 404;
}
