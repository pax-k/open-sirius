# 0009. Billing recomputes each closed day from deduplicated clean events

- **Status:** Accepted
- **Date:** 2026-12-11
- **Supersedes:** part of [ADR 0006](0006-event-keying-and-dedupe.md): the Layer 2 sort key and the billing sentence ("Billing reads only closed daily rollups").

## Context

ADR 0006 has billing read "closed daily rollups". Two ClickHouse behaviors make that unsafe:
- **Materialized views aggregate on insert.** A duplicate that slips past the `stream-workers`
  window (a late retry, or the Kafka engine's at-least-once delivery) is added to the rollup
  before `ReplacingMergeTree` ever merges it away. The rollup overcounts, and nothing corrects it.
- **`ReplacingMergeTree` dedupes on its full sort key, within one partition, at some later merge.**
  The raw tables were sorted by `(tenant, line_item, ts)` (in the earlier ARCHITECTURE.md draft). Two retries of one beacon with different
  receive times would both survive, and two different events with the same timestamp could be
  merged into one.

A small overcount is fine for a report two minutes behind real time. It is not fine for an
invoice.

## Decision

- **Raw tables** (fed from `beacons.clean`) are sorted by `(tenant, line_item, event_id,
  beacon_type)` and partitioned by the day of the tracking token's issue time. Retries of one
  event share the sort key and the partition, so `ReplacingMergeTree` can remove them.
  `ReplacingMergeTree` is a storage backstop, not the guarantee.
- **Billing never reads incremental rollups.** For each account and day, the `billing` job
  recomputes totals from the raw tables, grouping by `(event_id, beacon_type)` (`argMax`, or
  `FINAL`, which is equivalent with the sort key above). That result is the reconciled rollup
  written to the ledger.
- **A day closes** at the end of the account's local day plus a grace period at least as long as
  the tracking token's maximum age, after which no new event for that day can be accepted.
- **Late corrections** (for example a replay from a dead-letter topic) never edit a closed day.
  They are appended to the ledger as an adjustment entry on a later day.
- **Reports** keep reading the incremental rollups, and may overcount briefly.

## Alternatives considered

| Option | Why not |
|---|---|
| Bill from daily materialized-view rollups (ADR 0006) | They keep duplicates that arrive after the `stream-workers` window |
| `OPTIMIZE … FINAL` before each close | Expensive on large partitions and still depends on the sort key being right |
| Dedupe in Valkey before ClickHouse | Rejected in ADR 0006: a network call per event, and Valkey becomes critical to the pipeline |

## Consequences

- **Easier:** invoices match deduplicated events exactly, and the close can be rerun safely.
- **Harder:** the close scans a day of raw events per account; that is fine at the expected
  volumes, and partitioning keeps it to at most two daily partitions (the account's local day spans two UTC days).
- **Tokens need an issue time and a maximum age** (R0.6 in the [roadmap](../../ROADMAP.md)), which
  also bounds the in-flight term of the overspend bound in ADR 0003.

## Later notes

- `tenant` in the sort key is the advertiser account ([glossary](../domain/glossary.md), [ARCHITECTURE.md Domain model](../../ARCHITECTURE.md#domain-model)).
- Which instant assigns an event to an account's billing day, and the partition time zone, are open; see [Pending decisions](README.md#pending-decisions). Podcast events have no token issue time, so the [R4.4](../../ROADMAP.md#m4-audio-delivery) ADR defines their key.
