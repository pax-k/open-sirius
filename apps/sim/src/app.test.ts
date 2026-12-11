import type { BidResponse } from "@open-sirius/openrtb";
import { expect, test } from "bun:test";
import { app } from "./app";

test("GET /healthz is 200", async () => {
  const res = await app.request("/healthz");
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ service: "sim", ok: true });
});

test("GET /readyz is 200", async () => {
  const res = await app.request("/readyz");
  expect(res.status).toBe(200);
});

test("POST /bid returns a fixed 7.5 CPM bid with VAST, echoing the request and impression IDs", async () => {
  const res = await app.request("/bid", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ id: "req-42", imp: [{ id: "imp-7", audio: { mimes: ["audio/mpeg"] } }], tmax: 120 }),
  });
  expect(res.status).toBe(200);
  const body = (await res.json()) as BidResponse;
  expect(body.id).toBe("req-42");
  expect(body.cur).toBe("USD");
  const bid = body.seatbid?.[0]?.bid[0];
  expect(bid?.impid).toBe("imp-7");
  expect(bid?.price).toBe(7.5);
  expect(bid?.adm).toStartWith('<VAST version="4.2">');
});

test("POST /bid without a body still answers with fallback IDs", async () => {
  const res = await app.request("/bid", { method: "POST" });
  expect(res.status).toBe(200);
  const body = (await res.json()) as BidResponse;
  expect(body.id).toBe("sim-request");
  expect(body.seatbid?.[0]?.bid[0]?.impid).toBe("1");
});
