import { describe, expect, test } from "bun:test";
import { app } from "./app";

const validBody = {
  advertiserId: "adv-1",
  name: "Spring launch",
  startsAt: "2027-03-01T00:00:00Z",
  endsAt: "2027-03-31T23:59:59Z",
};

const post = (body: unknown, auth = true) =>
  app.request("/campaigns", {
    method: "POST",
    headers: { "content-type": "application/json", ...(auth ? { authorization: "Bearer dev" } : {}) },
    body: JSON.stringify(body),
  });

describe("campaign-api (mock)", () => {
  test("GET /healthz is 200", async () => {
    const res = await app.request("/healthz");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ service: "campaign-api", ok: true });
  });

  test("GET /readyz is 200", async () => {
    const res = await app.request("/readyz");
    expect(res.status).toBe(200);
  });

  test("GET /campaigns returns a campaigns array", async () => {
    const res = await app.request("/campaigns");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { campaigns: unknown };
    expect(Array.isArray(body.campaigns)).toBe(true);
  });

  test("POST /campaigns without auth is 401", async () => {
    const res = await post(validBody, false);
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ error: "unauthorized" });
  });

  test("POST /campaigns with auth and a valid body is 201", async () => {
    const res = await post(validBody);
    expect(res.status).toBe(201);
    const campaign = (await res.json()) as Record<string, unknown>;
    expect(campaign).toMatchObject({ ...validBody, timezone: "UTC" });
    expect(typeof campaign.id).toBe("string");
  });

  test("POST /campaigns with an invalid body is 400", async () => {
    const res = await post({ name: "" });
    expect(res.status).toBe(400);
  });
});
