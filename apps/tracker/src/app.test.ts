import { expect, test } from "bun:test";
import { app } from "./app";

test("GET /healthz is 200", async () => {
  const res = await app.request("/healthz");
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ service: "tracker", ok: true });
});

test("GET /readyz is 200", async () => {
  const res = await app.request("/readyz");
  expect(res.status).toBe(200);
});

test("GET /t?b=…&tk=… is 204 with no body", async () => {
  const res = await app.request("/t?b=impression&tk=mock");
  expect(res.status).toBe(204);
  expect(await res.text()).toBe("");
});

test("GET /t without b is 400 with a JSON error", async () => {
  const res = await app.request("/t?tk=mock");
  expect(res.status).toBe(400);
  const body = (await res.json()) as { error: string };
  expect(body.error).toBeString();
});
