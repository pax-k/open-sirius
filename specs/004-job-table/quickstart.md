# Quickstart: validate the job table (R0.4)

A run guide for proving the feature works. Contracts: [jobs-table.md](contracts/jobs-table.md),
[job-queue-api.md](contracts/job-queue-api.md). Rules: [data-model.md](data-model.md).

## Prerequisites

- R0.1 and R0.3 done (ROADMAP.md status `done`): `bun run test:integration`, `bun run db:generate`,
  `bun run db:migrate`, `createTestDatabase()` exist.
- `bun install`; `.env` copied from `.env.example` (`DATABASE_URL`).

## 1. Unit run (no database)

With the `core` profile stopped:

```bash
bun test packages/db
```

Expect passing:
- `job-queue.contract.test.ts`: `jobQueueContract("in-memory", …)` (spec US5; SC-007).
- `worker.test.ts`: concurrency, heartbeat, handler timeout, claim lost, claim backoff 1, 2, 4 … 30 s,
  stop (spec US4).
- `validate.test.ts`, `kind.test.ts`, `backoff.test.ts`: field limits, kind pattern, backoff ranges
  (US1 scenario 4; US3 scenario 2).
- `jobs.schema.test.ts`: the generated migration contains every check constraint and both indexes.
- R0.3's drift and order checks with the new migration; `index.test.ts`: `InMemoryJobQueue` is not an
  export of `@open-sirius/db` (US5 scenario 1).
- `bun run typecheck` passes, including `jobs.types.test.ts` (`@ts-expect-error` on a payload that does
  not match its `JobKind`).

## 2. Migrate the local database

```bash
bun run infra:up
bun run db:migrate    # applies the jobs migration once; a second run applies 0
```

Inspect: `psql "$DATABASE_URL" -c '\d jobs'` shows the columns, checks and indexes of
[jobs-table.md](contracts/jobs-table.md).

## 3. Integration run

```bash
bun run test:integration
```

`jobs.integration.test.ts` (each `describe` on its own temporary database):

| Case | Proves |
|---|---|
| `jobQueueContract("postgres", postgresJobQueueFixture)` | US2, US3, US5 scenario 2 |
| Enqueue in committed vs rolled-back transaction | US1 scenario 1; SC-002 (first half) |
| 10 enqueues of one kind and key from 4 concurrent producers → one row, same id | US1 scenario 2; SC-005 |
| 1,000 jobs, four `startJobWorker` loops, concurrency 4 each → each completed once, handler count 1,000, never two holders | US2 scenarios 1–2; SC-001 |
| Idle loop picks up a newly committed job < 2 s | US4 scenario 8; SC-002 |
| Stop a worker mid-handler without recording (simulated crash), visibility 2 s → job claimable within 3 s; stale `complete` throws `JobClaimLostError` | US2 scenario 5; SC-003 |
| Always-failing handler, `maxAttempts: 3`, backoff base 100 ms → dead after 3 attempts, waits in range, third error kept | US3 scenarios 1–3; SC-004 |
| `PermanentJobError` → dead after 1 attempt | US3 scenario 4; SC-004 |
| Handler slower than `handlerTimeoutMs: 500` → signal aborted, job failed with `JobTimeoutError` | US4 scenario 4 |
| Database refuses connections (`ALTER DATABASE … ALLOW_CONNECTIONS false` + `pg_terminate_backend`) while a loop runs; re-allowed → new job claimed < 31 s | US4 scenario 6; SC-006 |
| `enqueueJob` against `127.0.0.1:1` → error recognised by `isDbUnavailable`, nothing written | US1 scenario 5 |

## 4. Bookkeeping

```bash
grep -rn "MOCK(R0.4" apps packages          # no output (SC-008)
bun run typecheck && bun test && bun run roadmap:graph --check
```

All of the above against the `core` profile is SC-009.
