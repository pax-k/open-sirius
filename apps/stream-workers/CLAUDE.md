# stream-workers: agent notes

Pipeline worker: consumes `beacons.raw`, dedupes, filters invalid traffic, writes `beacons.clean` and `dlq.*`, updates spend and cap counters and fires `burl`. Endpoints, run commands and current mocks are in [README.md](README.md).

## Rules here

- Only writer of spend (`spend:{li}`) and frequency caps (`fc:{listener}:…`) in Valkey, flushed from in-memory sums every 1 s; key layouts come from `packages/pacing` ([state and counters](../../ARCHITECTURE.md#state-and-counters), [constitution III](../../.specify/memory/constitution.md#iii-one-writer-per-piece-of-state)).
- Only producer of `beacons.clean` and of `dlq.beacons.raw`; it consumes only `beacons.raw` ([Kafka topics](../../ARCHITECTURE.md#kafka-topics)).
- Count from clean impressions only: spend, caps and `burl` fire after dedupe on `(event_id, beacon_type)` and the GIVT filter, never from decisions or auction wins ([constitution II](../../.specify/memory/constitution.md#ii-impressions-are-the-source-of-truth), [ADR 0003](../../docs/adr/0003-count-at-impression-with-budget-leases.md), [ADR 0006](../../docs/adr/0006-event-keying-and-dedupe.md)).
- The dedupe window is per-partition memory, not shared state. Rate-based SIVT needs shared counters and comes post-MVP ([R9.5](../../ROADMAP.md#m9-data-identity-and-measurement)).
- Never call an LLM ([ADR 0005](../../docs/adr/0005-genai-in-control-plane-only.md)). Background loops start from `start()`, never on import.

## Working on it

- Roadmap: R1.8, R2.2, R3.4, R4.3, and R0.5 for `/readyz` ([ROADMAP.md](../../ROADMAP.md)). Markers: `grep -rn "MOCK(" apps/stream-workers/src`.
- Tests: `bun test apps/stream-workers`. Keep dedupe and filter logic testable without Kafka; consuming, producing and Valkey flushes are integration tests ([testing](../../docs/testing.md#kinds-of-test)).
- Flow: [events](../../ARCHITECTURE.md#3-events) and [pacing and billing](../../ARCHITECTURE.md#4-pacing-and-billing).
