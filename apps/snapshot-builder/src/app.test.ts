import { describe, expect, test } from "bun:test";
import { app, start } from "./app";

describe("snapshot-builder (mock)", () => {
  test("GET /healthz is 200", async () => {
    const res = await app.request("/healthz");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ service: "snapshot-builder", ok: true });
  });

  test("GET /readyz is 200", async () => {
    const res = await app.request("/readyz");
    expect(res.status).toBe(200);
  });

  test("GET /snapshots/latest returns the hard-coded pointer", async () => {
    const res = await app.request("/snapshots/latest");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      version: 1,
      path: "snapshots/v1",
      builtAt: "2026-12-11T00:00:00.000Z",
      mock: true,
    });
  });

  test("start() returns a stop function", () => {
    const stop = start();
    expect(stop).toBeFunction();
    stop();
  });
});
