import { expect, test } from "bun:test";
import { proposeMapping, scoreAgainst, validateMapping } from "./index";

const targets = ["lineItemId", "impressions", "spendMicros", "date"];

test("proposes exact and partial matches with confidence", () => {
  const p = proposeMapping("src", ["line_item_id", "impressions_count", "notes"], targets);
  expect(p.mappings[0]).toMatchObject({ targetField: "lineItemId", confidence: 0.95 });
  expect(p.mappings[1]).toMatchObject({ targetField: "impressions", confidence: 0.6 });
  expect(p.mappings[2]?.targetField).toBeUndefined();
});

test("validation flags missing required fields", () => {
  const p = proposeMapping("src", ["line_item_id"], targets);
  expect(validateMapping(p, ["lineItemId", "date"]).errors).toEqual(['required field "date" is not mapped']);
});

test("eval scores against a golden mapping", () => {
  const p = proposeMapping("src", ["line_item_id", "day"], targets);
  expect(scoreAgainst(p, { line_item_id: "lineItemId", day: "date" })).toBe(0.5);
});
