import { describe, expect, test } from "bun:test";
import { app, start } from "./app";

const post = (body: string) =>
  app.request("/jobs/transcode", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
  });

describe("media-worker (mock)", () => {
  test("GET /healthz is 200", async () => {
    const res = await app.request("/healthz");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ service: "media-worker", ok: true });
  });

  test("GET /readyz is 200", async () => {
    const res = await app.request("/readyz");
    expect(res.status).toBe(200);
  });

  test("POST /jobs/transcode returns 202 with a mock job id", async () => {
    const res = await post(JSON.stringify({ creativeId: "cr-123" }));
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ jobId: "mock-job-1", creativeId: "cr-123" });
  });

  test("POST /jobs/transcode without creativeId returns 400", async () => {
    expect((await post(JSON.stringify({}))).status).toBe(400);
    expect((await post("not json")).status).toBe(400);
  });

  test("start() returns a stop function", () => {
    const stop = start();
    expect(stop).toBeFunction();
    stop();
  });
});
