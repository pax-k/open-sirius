import { describe, expect, test } from "bun:test";
import { app, start } from "./app";

describe("pacing-controller (mock)", () => {
  test("GET /healthz is 200", async () => {
    const res = await app.request("/healthz");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ service: "pacing-controller", ok: true });
  });

  test("GET /readyz is 200", async () => {
    const res = await app.request("/readyz");
    expect(res.status).toBe(200);
  });

  test("GET /throttles returns three throttles between 0 and 1", async () => {
    const res = await app.request("/throttles");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { throttles: Record<string, number>; mock: boolean };
    expect(body.mock).toBe(true);
    const values = Object.values(body.throttles);
    expect(values).toHaveLength(3);
    for (const v of values) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });

  test("start() returns a stop function", () => {
    const stop = start();
    expect(stop).toBeFunction();
    stop();
  });
});
