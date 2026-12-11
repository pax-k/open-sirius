# snapshot-builder: agent notes

Pipeline worker that turns outbox changes into the versioned decision index and publishes its pointer ([flow 1](../../ARCHITECTURE.md#1-control-plane--hot-path), [ADR 0002](../../docs/adr/0002-snapshots-in-object-storage.md)). Endpoints and what is mocked are in [README.md](README.md).

## Rules here

- Only writer of the decision index in MinIO (`snapshots/v{N}`) and of the Valkey `snapshot:latest` pointer, including rollback ([State and counters](../../ARCHITECTURE.md#state-and-counters)).
- The outbox rows belong to `campaign-api`: this app only marks them done (processing fields), never inserts or edits their payload ([constitution III](../../.specify/memory/constitution.md#iii-one-writer-per-piece-of-state), [ADR 0004](../../docs/adr/0004-postgres-outbox-and-job-table.md)).
- The index format is a contract whose home is `packages/decisioning`; build it with that package and change the format there first ([constitution V](../../.specify/memory/constitution.md#v-contracts-before-code)).
- Snapshots are immutable files, never Kafka messages ([Kafka topics](../../ARCHITECTURE.md#kafka-topics)).
- MinIO down: `ad-server` keeps serving the last loaded snapshot, so a failed build must leave `snapshot:latest` pointing at the last good version ([failure policy](../../ARCHITECTURE.md#failure-policy)).
- The whole path from campaign change to live has a < 30 s budget, with 5–10 s of batching here ([Latency budgets](../../ARCHITECTURE.md#latency-budgets)).

## Working on it

- Roadmap entries: R0.5 (readiness), R1.3 (build and publish), R3.3 (deals and floors in the snapshot) in [ROADMAP.md](../../ROADMAP.md). Markers: `grep -rn "MOCK(" apps/snapshot-builder/src`.
- Tests: `bun test apps/snapshot-builder`. Unit tests call `app.request(...)`; the background loop starts only through `start()`, never on import, so tests don't leak timers. Outbox, MinIO and Valkey work adds `*.integration.test.ts` files ([docs/testing.md](../../docs/testing.md)).
- Design and review work follows the [build-right-engineering-principles](../../.claude/skills/build-right-engineering-principles/SKILL.md) skill.
