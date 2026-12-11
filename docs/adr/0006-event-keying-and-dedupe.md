# 0006. Kafka topics keyed by `event_id`, with two layers of dedupe

- **Status:** Accepted; the Layer 2 sort key and billing sentence superseded by [ADR 0009](0009-billing-from-deduplicated-events.md). The current table layout is in [ARCHITECTURE.md Data](../../ARCHITECTURE.md#data).
- **Date:** 2026-12-11

## Context

Beacons are the source of truth for spend, caps, reports and billing. Duplicates are normal:
- players and SSAI servers retry
- `tracker` may produce twice after a timeout
- ClickHouse's Kafka engine delivers at least once.

The first design keyed `beacons.clean` by `line_item_id`, which sends a large campaign's traffic to a single partition.

## Decision

- **Every ad decision gets a signed `event_id`**, carried in all of its tracking URLs. `tracker` rejects unsigned or tampered beacons.
- **Dedupe key:** `(event_id, beacon_type)`. One decision legitimately produces several beacon types (impression, start, quartiles, complete).
- **Topic keys:**
  - `beacons.raw` and `beacons.clean` are keyed by `event_id`. Every beacon from one decision lands on the same partition, and load spreads evenly whatever the campaign size.
  - `auctions` is keyed by `request_id`.
  - Dead-letter topics keep the original key.
- **Layer 1 dedupe:** `stream-workers` keep a bounded in-memory window per partition, sized by time, of keys already seen. Because of the keying, this needs no shared store.
- **Layer 2 dedupe:** ClickHouse raw tables use `ReplacingMergeTree` on `(event_id, beacon_type)` as the backstop. Billing reads only closed daily rollups.
- **`tracker`** replies 204 only after Kafka acknowledges the write (`acks=all`). If Kafka is down it replies 503, so the client retries.

## Alternatives considered

| Option | Why not |
|---|---|
| Key by `line_item_id` | Hot partitions for large campaigns |
| Dedupe in Valkey with `SET NX` | One more network call per event, and Valkey becomes critical to the pipeline |
| Kafka exactly-once transactions | Complex, client support under Bun is uncertain, and it doesn't cover retries from clients |
| Reply 204 before the Kafka ack | Lower latency, but loses billable events if `tracker` crashes |

## Consequences

- **Counts are effectively exactly once**, without distributed transactions. (Since [ADR 0009](0009-billing-from-deduplicated-events.md) this holds for billing; incremental rollups and reports may overcount briefly.)
- **Aggregating per line item** happens in `stream-workers` memory (flushed every second) and in ClickHouse materialized views, not through partitioning.
- **Dedupe window:** duplicates arriving after the in-memory window has passed are caught only by ClickHouse. Size the window from measured retry delays.
- **Beacon latency** includes the Kafka ack, which is within the 30 ms target and invisible to listeners.

## Later notes

- [ADR 0009](0009-billing-from-deduplicated-events.md) adds an issue time and a maximum age to the signed tracking token that carries the `event_id`; `tracker` also rejects expired tokens ([R0.6](../../ROADMAP.md#r0-foundations), [R1.7](../../ROADMAP.md#m1-direct-sold-loop)).
