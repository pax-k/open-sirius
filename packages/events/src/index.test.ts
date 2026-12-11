import { expect, test } from "bun:test";
import { DedupeWindow, InMemoryBus, dedupeKey, signTracking, verifyTracking, type TrackingContext } from "./index";

const ctx: TrackingContext = {
  eventId: "e1",
  lineItemId: "li",
  creativeId: "cr",
  zoneId: "z",
  listenerId: "L",
  priceMicros: 5,
  issuedAt: 0,
};

test("signed tokens round-trip", () => {
  expect(verifyTracking(signTracking(ctx, "s"), "s")).toEqual(ctx);
});

test("tampered or wrongly signed tokens are rejected", () => {
  const token = signTracking(ctx, "s");
  const forged = signTracking({ ...ctx, priceMicros: 999 }, "other");
  expect(verifyTracking(token, "wrong")).toBeUndefined();
  expect(verifyTracking(`${forged.split(".")[0]}.${token.split(".")[1]}`, "s")).toBeUndefined();
  expect(verifyTracking("garbage", "s")).toBeUndefined();
});

test("dedupe catches repeats within the window, per beacon type", () => {
  const w = new DedupeWindow(10, 1000);
  expect(w.isDuplicate(dedupeKey("e1", "start"), 0)).toBe(false);
  expect(w.isDuplicate(dedupeKey("e1", "start"), 10)).toBe(true);
  expect(w.isDuplicate(dedupeKey("e1", "complete"), 10)).toBe(false);
  expect(w.isDuplicate(dedupeKey("e1", "start"), 5000)).toBe(false);
});

test("dedupe window stays bounded", () => {
  const w = new DedupeWindow(3, 60_000);
  for (let i = 0; i < 10; i++) w.isDuplicate(`k${i}`, i);
  expect(w.size).toBe(3);
});

test("in-memory bus delivers to subscribers", async () => {
  const bus = new InMemoryBus();
  const got: string[] = [];
  bus.subscribe<string>("t", (e) => got.push(e.value));
  await bus.send("t", "k", "hello");
  expect(got).toEqual(["hello"]);
  expect(bus.counts.get("t")).toBe(1);
});
