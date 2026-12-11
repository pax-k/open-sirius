import { expect, test } from "bun:test";
import { app, start } from "./app";

test("GET /healthz is 200", async () => {
  const res = await app.request("/healthz");
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ service: "log-ingest", ok: true });
});

test("GET /readyz is 200", async () => {
  const res = await app.request("/readyz");
  expect(res.status).toBe(200);
});

test("GET /status returns the mock status", async () => {
  const res = await app.request("/status");
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ lastRunAt: null, filesProcessed: 0, mock: true });
});

test("start() returns a stop function", () => {
  const stop = start();
  expect(typeof stop).toBe("function");
  stop();
});
