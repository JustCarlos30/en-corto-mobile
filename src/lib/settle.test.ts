import { describe, expect, it } from "vitest";
import { chargeSettled, pollUntil } from "./settle";

const instant = async () => {};

describe("pollUntil", () => {
  it("sondea hasta que se asienta", async () => {
    const states = ["pending", "pending", "cancelled"];
    let calls = 0;
    const r = await pollUntil(
      async () => states[calls++] as string,
      chargeSettled,
      { sleep: instant },
    );
    expect(r).toEqual({ value: "cancelled", settled: true });
    expect(calls).toBe(3);
  });

  it("reintenta tras errores de red y se rinde al vencer", async () => {
    let calls = 0;
    const r = await pollUntil(
      async () => {
        calls++;
        if (calls === 1) throw new Error("red");
        return "pending";
      },
      chargeSettled,
      { sleep: instant, intervalMs: 1000, timeoutMs: 3000 },
    );
    expect(r).toEqual({ value: "pending", settled: false });
    expect(calls).toBe(3);
  });

  it("se detiene al abortar (llegó el evento)", async () => {
    const ctl = new AbortController();
    let calls = 0;
    const r = await pollUntil(
      async () => {
        calls++;
        ctl.abort();
        return "pending";
      },
      chargeSettled,
      { sleep: instant, signal: ctl.signal },
    );
    expect(calls).toBe(1);
    expect(r.settled).toBe(false);
  });
});
