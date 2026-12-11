import { describe, expect, test } from "bun:test";
import { app, start } from "./app";

describe("billing (mock)", () => {
  test("GET /healthz is 200", async () => {
    const res = await app.request("/healthz");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ service: "billing", ok: true });
  });

  test("GET /readyz is 200", async () => {
    const res = await app.request("/readyz");
    expect(res.status).toBe(200);
  });

  test("POST /close?date=... returns 202 with a mock close", async () => {
    const res = await app.request("/close?date=2026-12-10", { method: "POST" });
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ date: "2026-12-10", status: "mock-closed", ledgerEntries: 0 });
  });

  test("POST /close without date returns 400", async () => {
    const res = await app.request("/close", { method: "POST" });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(typeof body.error).toBe("string");
  });

  test("start() returns a stop function", () => {
    const stop = start();
    expect(stop).toBeFunction();
    stop();
  });
});
