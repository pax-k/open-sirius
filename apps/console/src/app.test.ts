import { SERVICES } from "@open-sirius/config";
import { expect, test } from "bun:test";
import { app, type ServicesResponse } from "./app";

test("GET /healthz is 200", async () => {
  const res = await app.request("/healthz");
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ service: "console", ok: true });
});

test("GET /readyz is 200", async () => {
  const res = await app.request("/readyz");
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ service: "console", ready: true });
});

test("GET /api/services lists every service with a mock status", async () => {
  const res = await app.request("/api/services");
  expect(res.status).toBe(200);
  const body = (await res.json()) as ServicesResponse;
  expect(body.services.map((s) => s.name)).toEqual(SERVICES);
  for (const s of body.services) {
    expect(s.url).toStartWith("http");
    expect(s.status).toBe("unknown (mock)");
  }
});
