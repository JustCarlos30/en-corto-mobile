import { describe, expect, it } from "vitest";
import {
  ApiError,
  call,
  errorMessage,
  isUnavailableMessage,
  UNAVAILABLE_MESSAGE,
} from "./errors";

const result = (status: number, body: unknown, headers: HeadersInit = {}) =>
  Promise.resolve({
    error: body,
    response: new Response(null, { status, headers }),
  });

describe("503 unavailable", () => {
  it("se dice con calma, sin importar el texto del servidor", async () => {
    const e = await call(
      result(
        503,
        {
          error: { code: "unavailable", message: "Mongo se cayó: ECONNRESET" },
        },
        { "retry-after": "60" },
      ),
    ).catch((x: unknown) => x);
    if (!(e instanceof ApiError)) throw new Error("se esperaba ApiError");
    expect(e).toBeInstanceOf(ApiError);
    expect(e.status).toBe(503);
    expect(e.code).toBe("unavailable");
    expect(e.retryAfter).toBe(60);
    expect(errorMessage(e)).toBe(UNAVAILABLE_MESSAGE);
    expect(isUnavailableMessage(errorMessage(e))).toBe(true);
  });

  it("un error normal conserva el texto del servidor", async () => {
    const e = await call(
      result(422, { error: { code: "unprocessable", message: "Paso 1: no." } }),
    ).catch((x: unknown) => x);
    expect(errorMessage(e)).toBe("Paso 1: no.");
    expect(isUnavailableMessage(errorMessage(e))).toBe(false);
  });
});
