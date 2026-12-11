/**
 * Pacing math: budget leases, the throttle controller and frequency-cap keys.
 *
 * Pure: yes (its *.integration.test.ts files may use Valkey)
 * Contract home for: Valkey key layouts and Lua scripts (constitution V)
 * Roadmap: R2.2, R2.3, R2.4
 *
 * See docs/adr/0003-count-at-impression-with-budget-leases.md and ARCHITECTURE.md#budget-leases.
 */

export interface LeaseInput {
  spentMicros: number;
  activeLeaseMicros: number;
  budgetMicros: number;
  requestMicros: number;
}

/**
 * How much budget to grant. Grants only while spend plus active leases is below budget,
 * and never more than what's left. The real version runs as a Lua script in Valkey (R2.4).
 */
export function grantLease({ spentMicros, activeLeaseMicros, budgetMicros, requestMicros }: LeaseInput): number {
  const remaining = budgetMicros - spentMicros - activeLeaseMicros;
  return remaining > 0 ? Math.min(requestMicros, remaining) : 0;
}

/** Lease size: about `seconds` of planned spend (10–30 s per the ADR). */
export function leaseSize(plannedSpendPerSecondMicros: number, seconds = 20): number {
  return Math.max(1, Math.round(plannedSpendPerSecondMicros * seconds));
}

/** Share of the flight that has elapsed, 0–1. */
export function plannedRatio(nowMs: number, startMs: number, endMs: number): number {
  if (endMs <= startMs) return 1;
  return Math.min(1, Math.max(0, (nowMs - startMs) / (endMs - startMs)));
}

export interface ThrottleInput {
  current: number;
  /** Spent / budget. */
  spentRatio: number;
  /** Expected spent / budget at this point in the flight. */
  plannedRatio: number;
  gain?: number;
}

/**
 * Proportional controller: ahead of plan → lower the throttle, behind → raise it. Clamped to 0–1.
 * MOCK(R2.3): no integral term, day-parts or time zones. Real: the controller R2.3 specs, in the
 * campaign time zone and day-parts (ARCHITECTURE.md#4-pacing-and-billing).
 */
export function nextThrottle({ current, spentRatio, plannedRatio, gain = 0.5 }: ThrottleInput): number {
  const error = plannedRatio - spentRatio;
  return Math.min(1, Math.max(0, current + gain * error));
}

/**
 * Frequency-cap counter key. The `{listenerId}` hash tag keeps every cap for one listener
 * on one Valkey Cluster shard, so a single MGET reads them all.
 */
export function capKey(listenerId: string, lineItemId: string, windowSeconds: number, nowMs: number): string {
  const windowStart = Math.floor(nowMs / 1000 / windowSeconds) * windowSeconds;
  return `fc:{${listenerId}}:${lineItemId}:${windowSeconds}:${windowStart}`;
}
