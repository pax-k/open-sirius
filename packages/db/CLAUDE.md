# packages/db: agent notes

The contract and adapter package for Postgres: today the outbox and job-queue interfaces with in-memory doubles, from R0.3 the Drizzle schemas over `Bun.sql`, migrations, the outbox poller and the job table. Exports are in the [src/index.ts](src/index.ts) header.

## Rules here

- This is the home of Postgres tables, outbox rows and job payloads. A new or changed table or payload is agreed in a plan and lands here before any app uses it ([constitution V](../../.specify/memory/constitution.md#v-contracts-before-code)).
- Every table has one writing app. Check [ARCHITECTURE.md#state-and-counters](../../ARCHITECTURE.md#state-and-counters) before adding a writer, and add a row for new state ([constitution III](../../.specify/memory/constitution.md#iii-one-writer-per-piece-of-state)).
- Outbox and job rows: each row type has one producer; consumers update only processing fields (status, attempts, lock and visibility timeout, result) ([ADR 0004](../../docs/adr/0004-postgres-outbox-and-job-table.md)).
- Campaign changes reach the hot path only through outbox, `snapshot-builder` and the MinIO snapshot. The hot path never imports this package ([constitution I](../../.specify/memory/constitution.md#i-hot-path-stays-hot)).
- Use `Bun.sql` under Drizzle; no `pg` or `postgres.js`. Money columns are integer micros ([ADR 0010](../../docs/adr/0010-money-as-integer-micros.md)).
- `InMemoryOutbox` and `InMemoryJobQueue` are test doubles still in the main export. R0.3 and R0.4 move them to a `testing` export; production code never imports them ([docs/testing.md#test-doubles](../../docs/testing.md#test-doubles)).

## Working on it

- Roadmap entries ([ROADMAP.md](../../ROADMAP.md)): R0.3 (Drizzle, migrations, outbox poller), R0.4 (job table), R0.8 (auth tables in the R0.3 migrations), R1.1, R2.5, R4.1, R5.3. Markers: `grep -rn "MOCK(" packages/db/src`.
- Tests: `bun test packages/db` runs the in-memory unit tests. Anything against real Postgres (migrations, `SKIP LOCKED` claims, visibility timeouts) is a `*.integration.test.ts` on the `core` Compose profile ([docs/testing.md#integration-tests](../../docs/testing.md#integration-tests)).
- Postgres down: control-plane writes fail with an error and the hot path keeps serving ([ARCHITECTURE.md#failure-policy](../../ARCHITECTURE.md#failure-policy)).
