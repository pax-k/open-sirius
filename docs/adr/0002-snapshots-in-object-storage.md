# 0002. Decision snapshots stored in MinIO with a pointer

- **Status:** Accepted
- **Date:** 2026-12-11

## Context

`ad-server` must decide from memory: it can't query Postgres on the hot path. It needs a complete, consistent copy of active campaigns, line items, creatives, deals and targeting rules, and it needs updates within 30 seconds of a change.

The first design sent snapshots through a Kafka topic fed by the Postgres outbox. That had three problems:
- The outbox carries row changes, not snapshots. Nothing actually built a snapshot.
- Full snapshots grow past Kafka's default 1 MB message limit.
- A newly started instance has no simple way to get the current snapshot.

## Decision

- A **`snapshot-builder`** service polls the outbox and collects changes for 5–10 seconds.
- It then builds the full decision index in the format defined by `packages/decisioning`.
- It writes the index as an immutable file to MinIO at `snapshots/v{N}`.
- It sets the Valkey key `snapshot:latest = N` and sends a pub/sub notification.
- `ad-server` downloads the new version, parses it in a Bun `Worker` (off the request loop) and swaps it in atomically. Instances add random jitter so they don't all reload at once.
- A new instance loads `snapshot:latest` before it reports ready.
- Rollback means setting `snapshot:latest` to an earlier version.

## Alternatives considered

| Option | Why not |
|---|---|
| Snapshots through a Kafka topic | Message size limits, compaction tuning and awkward startup |
| Each `ad-server` applies row-change events itself | Every instance rebuilds the same index; ordering bugs give instances different views |
| `ad-server` reads Postgres or a cache per request | Puts a network dependency and its failures on the hot path |

## Consequences

- **Easier:** startup, rollback and debugging. A snapshot is a file you can download and inspect. All instances serve exactly the same version.
- **Harder:** one more service to run. The 5–10 s batching window is part of the 30 s freshness budget.
- **Failure mode:** if MinIO or `snapshot-builder` is down, `ad-server` keeps serving the last version. An alert fires when the snapshot is older than 5 minutes.
- **Watch:** snapshot size and parse time as campaigns grow. If parsing gets slow, move to an incremental or memory-mapped format.
