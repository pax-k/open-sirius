import { expect, test } from "bun:test";
import type { BidResponse } from "@open-sirius/openrtb";
import { app } from "./app";

const post = (path: string, body: string) =>
  app.request(path, { method: "POST", headers: { "content-type": "application/json" }, body });

test("GET /healthz is 200", async () => {
  const res = await app.request("/healthz");
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ service: "rtb-gateway", ok: true });
});

test("GET /readyz is 200", async () => {
  const res = await app.request("/readyz");
  expect(res.status).toBe(200);
});

test("POST /openrtb2/auction echoes the request id in a one-bid response", async () => {
  const res = await post("/openrtb2/auction", JSON.stringify({ id: "req-42", imp: [{ id: "1", audio: { mimes: ["audio/mpeg"] } }] }));
  expect(res.status).toBe(200);
  const body = (await res.json()) as BidResponse;
  expect(body.id).toBe("req-42");
  expect(body.cur).toBe("USD");
  expect(body.seatbid).toHaveLength(1);
  const bid = body.seatbid?.[0]?.bid[0];
  expect(bid?.impid).toBe("1");
  expect(typeof bid?.price).toBe("number");
  expect(bid?.burl).toBeString();
});

test("POST /openrtb2/auction without an id or with a bad body still bids", async () => {
  const res = await post("/openrtb2/auction", "not json");
  expect(res.status).toBe(200);
  const body = (await res.json()) as BidResponse;
  expect(body.id).toBe("mock-request");
  expect(body.seatbid?.[0]?.bid).toHaveLength(1);
});

test("POST /openrtb2/auction?nobid=1 is 204 with no body", async () => {
  const res = await post("/openrtb2/auction?nobid=1", JSON.stringify({ id: "req-1" }));
  expect(res.status).toBe(204);
  expect(await res.text()).toBe("");
});
