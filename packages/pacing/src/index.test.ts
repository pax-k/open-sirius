import { expect, test } from "bun:test";
import { capKey, grantLease, nextThrottle, plannedRatio } from "./index";

test("lease is capped by remaining budget", () => {
  expect(grantLease({ spentMicros: 900, activeLeaseMicros: 50, budgetMicros: 1000, requestMicros: 100 })).toBe(50);
});

test("no lease once spend plus leases reaches budget", () => {
  expect(grantLease({ spentMicros: 950, activeLeaseMicros: 50, budgetMicros: 1000, requestMicros: 100 })).toBe(0);
});

test("throttle drops when ahead of plan and stays within 0–1", () => {
  expect(nextThrottle({ current: 0.5, spentRatio: 0.8, plannedRatio: 0.5 })).toBeCloseTo(0.35);
  expect(nextThrottle({ current: 0.05, spentRatio: 1, plannedRatio: 0 })).toBe(0);
  expect(nextThrottle({ current: 0.95, spentRatio: 0, plannedRatio: 1 })).toBe(1);
});

test("plannedRatio is clamped to the flight", () => {
  expect(plannedRatio(50, 0, 100)).toBe(0.5);
  expect(plannedRatio(200, 0, 100)).toBe(1);
});

test("cap keys share a hash tag per listener and roll over per window", () => {
  const a = capKey("L1", "li", 3600, 0);
  const b = capKey("L1", "li", 3600, 3_600_000);
  expect(a).toStartWith("fc:{L1}:");
  expect(a).not.toBe(b);
});
