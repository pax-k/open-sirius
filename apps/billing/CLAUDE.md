# billing: agent notes

Pipeline worker that closes each account's day into an append-only Postgres ledger ([flow 4](../../ARCHITECTURE.md#4-pacing-and-billing), [ADR 0009](../../docs/adr/0009-billing-from-deduplicated-events.md)). Endpoints and what is mocked are in [README.md](README.md).

## Rules here

- Only writer of the billing ledger and of daily-close jobs in the job table ([State and counters](../../ARCHITECTURE.md#state-and-counters), [constitution III](../../.specify/memory/constitution.md#iii-one-writer-per-piece-of-state)).
- Bill only from clean events deduplicated by `(event_id, beacon_type)` for a closed day, recomputed from the ClickHouse raw tables. Never from live rollups, decisions or auction wins ([constitution II](../../.specify/memory/constitution.md#ii-impressions-are-the-source-of-truth), [Data](../../ARCHITECTURE.md#data)).
- The ledger is append-only: a late correction is an adjustment entry on a later day, never an update ([ADR 0009](../../docs/adr/0009-billing-from-deduplicated-events.md)).
- A day closes per account time zone, after local midnight plus a grace period at least as long as the token's maximum age. Pass time in explicitly ([docs/testing.md](../../docs/testing.md#unit-tests)).
- Money is integer micros ([ADR 0010](../../docs/adr/0010-money-as-integer-micros.md)).
- ClickHouse down: the close retries later ([failure policy](../../ARCHITECTURE.md#failure-policy)); runs as a job-table job with retries ([ADR 0004](../../docs/adr/0004-postgres-outbox-and-job-table.md)).

## Working on it

- Roadmap entries: R0.5 (readiness), R2.5 (daily close) in [ROADMAP.md](../../ROADMAP.md); R4.4 decides how podcast log impressions reach billing. Markers: `grep -rn "MOCK(" apps/billing/src`.
- Tests: `bun test apps/billing`. Unit tests call `app.request(...)`; the schedule starts only through `start()`. Ledger and ClickHouse work adds `*.integration.test.ts` files ([docs/testing.md](../../docs/testing.md)).
- Design and review work follows the [build-right-engineering-principles](../../.claude/skills/build-right-engineering-principles/SKILL.md) skill.
