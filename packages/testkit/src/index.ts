/**
 * Fixtures and sample data for tests; later golden VAST and OpenRTB files and contract tests.
 *
 * Pure: yes (data only)
 * Contract home for: none (holds golden fixtures for external consumers, constitution V)
 * Roadmap: R0.1
 *
 * For tests only: production code never imports it (constitution VII).
 */
import { buildIndex, type DecisionContext, type DecisionIndex } from "@open-sirius/decisioning";
import type { BidRequest } from "@open-sirius/openrtb";
import type { Advertiser, Creative, LineItem } from "@open-sirius/schema";

export const SAMPLE_ZONE = "zone-morning-show";

export const advertisers: Advertiser[] = [
  { id: "adv-auto-1", name: "Northwind Motors", category: "auto" },
  { id: "adv-auto-2", name: "Contoso Cars", category: "auto" },
  { id: "adv-telco", name: "Fabrikam Mobile", category: "telecom" },
];

export const lineItems: LineItem[] = [
  {
    id: "li-northwind-guaranteed",
    campaignId: "cmp-northwind-q1",
    advertiserId: "adv-auto-1",
    category: "auto",
    zoneIds: [SAMPLE_ZONE],
    priority: 1,
    cpmMicros: 18_000_000,
    budgetMicros: 50_000_000_000,
    frequencyCap: { count: 3, windowSeconds: 86_400 },
    creativeIds: ["cr-northwind-30"],
  },
  {
    id: "li-contoso-standard",
    campaignId: "cmp-contoso-launch",
    advertiserId: "adv-auto-2",
    category: "auto",
    zoneIds: [SAMPLE_ZONE],
    priority: 2,
    cpmMicros: 22_000_000,
    budgetMicros: 20_000_000_000,
    creativeIds: ["cr-contoso-15"],
  },
  {
    id: "li-fabrikam-standard",
    campaignId: "cmp-fabrikam-always-on",
    advertiserId: "adv-telco",
    category: "telecom",
    zoneIds: [SAMPLE_ZONE, "zone-podcast-tech"],
    priority: 2,
    cpmMicros: 12_000_000,
    budgetMicros: 10_000_000_000,
    creativeIds: ["cr-fabrikam-30"],
  },
];

export const creatives: Creative[] = [
  { id: "cr-northwind-30", lineItemId: "li-northwind-guaranteed", mediaUrl: "https://cdn.example.test/northwind-30.mp3", mimeType: "audio/mpeg", durationSeconds: 30 },
  { id: "cr-contoso-15", lineItemId: "li-contoso-standard", mediaUrl: "https://cdn.example.test/contoso-15.mp3", mimeType: "audio/mpeg", durationSeconds: 15 },
  { id: "cr-fabrikam-30", lineItemId: "li-fabrikam-standard", mediaUrl: "https://cdn.example.test/fabrikam-30.mp3", mimeType: "audio/mpeg", durationSeconds: 30 },
];

export function sampleIndex(version = 1, builtAt = "2026-12-11T00:00:00.000Z"): DecisionIndex {
  return buildIndex(version, builtAt, lineItems, creatives);
}

/** Lets every line item through; tests override single methods. */
export const permissiveContext: DecisionContext = {
  throttle: () => 1,
  capReached: () => false,
  hasBudget: () => true,
  random: () => 0,
};

export function sampleBidRequest(overrides: Partial<BidRequest> = {}): BidRequest {
  return {
    id: "req-1",
    tmax: 200,
    app: { id: "app-sample-radio", publisher: { id: "pub-sample" } },
    imp: [{ id: "1", bidfloor: 5, bidfloorcur: "USD", audio: { mimes: ["audio/mpeg"], maxduration: 30 } }],
    source: { schain: { complete: 1, ver: "1.0", nodes: [{ asi: "open-sirius.example.test", sid: "pub-sample", hp: 1 }] } },
    ...overrides,
  };
}

/** Canonical fields an onboarded delivery report must map to (mock for packages/ai evals). */
export const CANONICAL_DELIVERY_FIELDS = ["date", "lineItemId", "zoneId", "impressions", "spendMicros"];
