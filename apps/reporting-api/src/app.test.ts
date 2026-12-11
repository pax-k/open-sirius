import { describe, expect, test } from "bun:test";
import { app } from "./app";

describe("reporting-api (mock)", () => {
  test("GET /healthz is 200", async () => {
    const res = await app.request("/healthz");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ service: "reporting-api", ok: true });
  });

  test("GET /readyz is 200", async () => {
    const res = await app.request("/readyz");
    expect(res.status).toBe(200);
  });

  test("GET /reports/delivery returns 3 rows", async () => {
    const res = await app.request("/reports/delivery?from=2027-01-01&to=2027-01-02");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { rows: Record<string, unknown>[] };
    expect(body.rows).toHaveLength(3);
    for (const row of body.rows) {
      expect(typeof row.date).toBe("string");
      expect(typeof row.lineItemId).toBe("string");
      expect(typeof row.impressions).toBe("number");
      expect(typeof row.completes).toBe("number");
      expect(typeof row.spendMicros).toBe("number");
    }
  });
});
