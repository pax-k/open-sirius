import { describe, expect, test } from "bun:test";
import { app } from "./app";

const propose = (body: unknown) =>
  app.request("/sources/propose", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

describe("onboarding (mock)", () => {
  test("GET /healthz is 200", async () => {
    const res = await app.request("/healthz");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ service: "onboarding", ok: true });
  });

  test("GET /readyz is 200", async () => {
    const res = await app.request("/readyz");
    expect(res.status).toBe(200);
  });

  test("POST /sources/propose returns the fixed proposal", async () => {
    const res = await propose({ sourceId: "src-1", csv: "show_name,downloads\nDaily,100\n" });
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown> & { mappings: unknown[] };
    expect(body).toMatchObject({ sourceId: "src-1", model: "mock", valid: true, errors: [] });
    expect(body.mappings).toHaveLength(3);
  });

  test("POST /sources/propose with an invalid body is 400", async () => {
    const res = await propose({ sourceId: "" });
    expect(res.status).toBe(400);
  });
});
