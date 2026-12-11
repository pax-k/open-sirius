import { expect, test } from "bun:test";
import type { Creative, LineItem } from "@open-sirius/schema";
import { buildIndex, decide, type DecisionContext } from "./index";

const li = (id: string, priority: number, cpm: number, category = "auto"): LineItem => ({
  id,
  campaignId: "c",
  advertiserId: "a",
  category,
  zoneIds: ["z1"],
  priority,
  cpmMicros: cpm,
  budgetMicros: 1_000_000_000,
  creativeIds: [`cr-${id}`],
});
const cr = (id: string): Creative => ({
  id: `cr-${id}`,
  lineItemId: id,
  mediaUrl: `https://cdn.example.test/${id}.mp3`,
  mimeType: "audio/mpeg",
  durationSeconds: 30,
});

const index = buildIndex(1, "2026-12-11T00:00:00Z", [li("low", 2, 9), li("high", 1, 5), li("telco", 1, 3, "telecom")], [
  cr("low"),
  cr("high"),
  cr("telco"),
]);

const open: DecisionContext = { throttle: () => 1, capReached: () => false, hasBudget: () => true, random: () => 0 };

test("priority beats CPM", () => {
  expect(decide(index, { zoneId: "z1", listenerId: "x" }, open)?.lineItem.id).toBe("high");
});

test("capped line items are skipped", () => {
  const ctx = { ...open, capReached: (id: string) => id === "high" };
  expect(decide(index, { zoneId: "z1", listenerId: "x" }, ctx)?.lineItem.id).toBe("telco");
});

test("competitive separation excludes categories already in the break", () => {
  const res = decide(index, { zoneId: "z1", listenerId: "x", excludeCategories: ["auto"] }, open);
  expect(res?.lineItem.id).toBe("telco");
});

test("a throttle of 0 removes a line item", () => {
  const ctx = { ...open, throttle: () => 0 };
  expect(decide(index, { zoneId: "z1", listenerId: "x" }, ctx)).toBeUndefined();
});

test("unknown zone gives no decision", () => {
  expect(decide(index, { zoneId: "nope", listenerId: "x" }, open)).toBeUndefined();
});
