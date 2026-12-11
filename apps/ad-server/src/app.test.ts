import { expect, test } from "bun:test";
import { serviceUrl } from "@open-sirius/config";
import { app } from "./app";

test("GET /healthz is 200", async () => {
  const res = await app.request("/healthz");
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ service: "ad-server", ok: true });
});

test("GET /readyz is 200", async () => {
  const res = await app.request("/readyz");
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ service: "ad-server", ready: true });
});

test("GET /vast?zone=… returns a 30 s VAST 4.2 audio ad", async () => {
  const res = await app.request("/vast?zone=zone-1");
  expect(res.status).toBe(200);
  expect(res.headers.get("content-type")).toContain("application/xml");
  const xml = await res.text();
  expect(xml).toContain('<VAST version="4.2">');
  expect(xml).toContain("<Duration>00:00:30.000</Duration>");
  expect(xml).toContain('type="audio/mpeg"');
  expect(xml).toContain(`<Impression><![CDATA[${serviceUrl("tracker")}/t?b=impression&tk=mock]]></Impression>`);
  for (const event of ["start", "firstQuartile", "midpoint", "thirdQuartile", "complete"]) {
    expect(xml).toContain(`<Tracking event="${event}"><![CDATA[${serviceUrl("tracker")}/t?b=${event}&tk=mock]]>`);
  }
});

test("GET /vast without zone returns an empty VAST (no fill)", async () => {
  const res = await app.request("/vast");
  expect(res.status).toBe(200);
  expect(res.headers.get("content-type")).toContain("application/xml");
  const xml = await res.text();
  expect(xml).toContain('<VAST version="4.2"/>');
  expect(xml).not.toContain("<Ad");
});
