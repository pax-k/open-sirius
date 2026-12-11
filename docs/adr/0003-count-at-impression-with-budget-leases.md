# 0003. Count from impressions; budget leases with a stated overspend bound

- **Status:** Accepted. The in-flight term of the overspend bound is limited by the tracking token's maximum age ([ADR 0009](0009-billing-from-deduplicated-events.md)); the complete formula lives in [ARCHITECTURE.md Budget leases](../../ARCHITECTURE.md#budget-leases).
- **Date:** 2026-12-11

## Context

Budgets and frequency caps must hold across many `ad-server` instances. Two facts make that hard:
- **Decisions aren't impressions.** Audio players often fetch ads before a break, and many fetched ads never play. Counting at decision time over-counts spend and caps.
- **Shared counters are hot.** Checking a central budget counter on every request makes one Valkey key per line item a bottleneck.

## Decision

**Count only from impressions.** `stream-workers` own the spend and frequency-cap counters and update them from clean impression events:
- Spend: summed in memory per partition and flushed every second with `HINCRBY spend:{li}`.
- Frequency caps: incremented on impression in `fc:{listener}:{li}:{window}`, with TTL equal to the window.

**Budget leases on the hot path:**
- An `ad-server` instance asks for a lease of up to N of spend for T seconds. A Lua script grants it only if spend plus active leases is below the budget.
- The instance decides locally until the lease runs out or expires. Expired leases drop out of the active set on their own.
- Lease size is about 10–30 seconds of planned spend, taken from the pacing rate.

**Pacing is separate.** `pacing-controller` writes a throttle probability per line item every 30–60 s. `ad-server` refreshes these in the background every 10 s.

**Frequency caps on the hot path** need one pipelined `MGET` per request. Keys share a Valkey Cluster hash tag on the listener ID, so the read hits one shard.

## Alternatives considered

| Option | Why not |
|---|---|
| Decrement a central budget on every decision | Hot keys, a Valkey call per request, and over-counting from unplayed ads |
| Count at decision, refund later if no impression | Complex refunds, and the refund window is unclear for prefetched ads |
| Split budget evenly across instances | Breaks when instances scale or traffic is uneven |
| Strict caps with distributed locks | Far too slow for the hot path |

## Consequences

- **Overspend bound:** at most instances × lease size, plus ads fetched but not yet played. This is documented and monitored; an alert fires if real overspend exceeds it.
- **Cap overshoot:** a listener can hear an ad slightly more than the cap while impressions are in flight. This is standard in the industry.
- **Valkey traffic** for budgets grows with the number of instances, not with requests.
- **Failure policy:** if Valkey is down, frequency caps fail open, and paid line items stop once their current lease expires, with house ads filling in.
