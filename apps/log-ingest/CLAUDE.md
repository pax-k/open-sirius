# log-ingest: agent notes

Pipeline worker: turns CDN and podcast download logs into impressions in `beacons.raw` using IAB Podcast Measurement 2.x rules. Endpoints, run commands and current mocks are in [README.md](README.md).

## Rules here

- Never call an LLM ([constitution I](../../.specify/memory/constitution.md#i-hot-path-stays-hot), [ADR 0005](../../docs/adr/0005-genai-in-control-plane-only.md)).
- It is one of the two producers of `beacons.raw` (with `tracker`), keyed by `event_id`. It does no dedupe, spend or cap counting; that is `stream-workers` ([Kafka topics](../../ARCHITECTURE.md#kafka-topics), [constitution III](../../.specify/memory/constitution.md#iii-one-writer-per-piece-of-state)).
- How a download maps to a line item and an `event_id`, its billing day and the maximum log delay are open until the R4.4 ADR. Write that ADR before building the mapping ([constitution II](../../.specify/memory/constitution.md#ii-impressions-are-the-source-of-truth)).
- Event payloads come from `packages/schema` and topic names and keys from `packages/events`; import them ([constitution V](../../.specify/memory/constitution.md#v-contracts-before-code)).
- Background loops start from `start()`, never on import, so tests don't leak timers ([testing](../../docs/testing.md#unit-tests)).

## Working on it

- Roadmap: R4.4, and R0.5 for `/readyz` ([ROADMAP.md](../../ROADMAP.md#m4-audio-delivery)). Markers: `grep -rn "MOCK(" apps/log-ingest/src`.
- Tests: `bun test apps/log-ingest`. Unit tests call `app.request(...)` and `start()`; MinIO and Kafka access are integration tests ([testing](../../docs/testing.md#kinds-of-test)).
- Flow: [events](../../ARCHITECTURE.md#3-events). Standard: [IAB Podcast Measurement 2.x](../../docs/domain/standards.md#iab-podcast-measurement-2x).
