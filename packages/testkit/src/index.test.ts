import { expect, test } from "bun:test";
import { decide } from "@open-sirius/decisioning";
import { SAMPLE_ZONE, permissiveContext, sampleIndex } from "./index";

// Golden fixture: the sample snapshot must keep producing this decision.
// If ad-server is ever ported (ADR 0001), the port must pass the same check.
test("sample index: guaranteed line item wins the morning show", () => {
  const decision = decide(sampleIndex(), { zoneId: SAMPLE_ZONE, listenerId: "L" }, permissiveContext);
  expect(decision?.lineItem.id).toBe("li-northwind-guaranteed");
  expect(decision?.creative.id).toBe("cr-northwind-30");
});

test("sample index: separation from auto falls through to telecom", () => {
  const decision = decide(sampleIndex(), { zoneId: SAMPLE_ZONE, listenerId: "L", excludeCategories: ["auto"] }, permissiveContext);
  expect(decision?.lineItem.id).toBe("li-fabrikam-standard");
});
