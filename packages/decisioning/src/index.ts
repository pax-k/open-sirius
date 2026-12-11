/**
 * Ad decision logic (targeting, eligibility, ranking, competitive separation) and the index format.
 *
 * Pure: yes (no I/O, no clocks, no globals; everything comes in as arguments)
 * Contract home for: snapshot index format (constitution V)
 * Roadmap: R1.3, R1.5, R1.6, R3.3
 *
 * The same code (and its golden fixtures) must hold if ad-server is ever ported (ADR 0001).
 */
import type { Creative, Id, LineItem } from "@open-sirius/schema";

/** The prebuilt index that snapshot-builder writes and ad-server loads (ADR 0002). */
export interface DecisionIndex {
  version: number;
  builtAt: string;
  lineItems: Record<Id, LineItem>;
  creatives: Record<Id, Creative>;
  /** zoneId → line item IDs eligible for that zone. */
  byZone: Record<Id, Id[]>;
}

export interface AdRequest {
  zoneId: Id;
  listenerId: string;
  /** Categories already in this break, for competitive separation. */
  excludeCategories?: string[];
}

/** State the decision needs from outside, supplied by ad-server (Valkey, leases, throttles). */
export interface DecisionContext {
  /** Pacing throttle, 0–1. */
  throttle(lineItemId: Id): number;
  capReached(lineItemId: Id): boolean;
  hasBudget(lineItemId: Id): boolean;
  /** Injected so tests are deterministic. Returns [0, 1). */
  random(): number;
}

export interface Decision {
  lineItem: LineItem;
  creative: Creative;
}

export function buildIndex(version: number, builtAt: string, lineItems: LineItem[], creatives: Creative[]): DecisionIndex {
  const byZone: Record<Id, Id[]> = {};
  for (const li of lineItems) {
    for (const zone of li.zoneIds) (byZone[zone] ??= []).push(li.id);
  }
  return {
    version,
    builtAt,
    lineItems: Object.fromEntries(lineItems.map((li) => [li.id, li])),
    creatives: Object.fromEntries(creatives.map((c) => [c.id, c])),
    byZone,
  };
}

/** Line items allowed to compete for this request, before ranking. */
export function eligible(index: DecisionIndex, req: AdRequest, ctx: DecisionContext): LineItem[] {
  const excluded = new Set(req.excludeCategories ?? []);
  return (index.byZone[req.zoneId] ?? [])
    .map((id) => index.lineItems[id])
    .filter((li): li is LineItem => li !== undefined)
    .filter((li) => !excluded.has(li.category))
    .filter((li) => li.creativeIds.some((id) => index.creatives[id]))
    .filter((li) => ctx.hasBudget(li.id))
    .filter((li) => !ctx.capReached(li.id))
    .filter((li) => ctx.random() < ctx.throttle(li.id));
}

/**
 * Ranks by priority (1 first), then CPM.
 * MOCK(R1.5): first creative only. Real: creative rotation (ARCHITECTURE.md#decision-priority).
 */
export function decide(index: DecisionIndex, req: AdRequest, ctx: DecisionContext): Decision | undefined {
  const [winner] = eligible(index, req, ctx).sort((a, b) => a.priority - b.priority || b.cpmMicros - a.cpmMicros);
  if (!winner) return undefined;
  const creative = winner.creativeIds.map((id) => index.creatives[id]).find((c) => c !== undefined);
  return creative ? { lineItem: winner, creative } : undefined;
}
