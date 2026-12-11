# Implementation Plan: Job table

**Branch**: `004-job-table` | **Date**: 2026-12-11 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/004-job-table/spec.md`

## Summary

R0.4 (depends on R0.3, [specs/003-postgres-foundation](../003-postgres-foundation/), which depends on
R0.1, [specs/001-test-and-ci-harness](../001-test-and-ci-harness/)) adds durable background work with
retries to `packages/db`. A `jobs` table (defined in `src/schema/jobs.ts`, migration generated with
`bun run db:generate`) holds each job's kind, optional unique key, JSON payload and processing fields.
Producers call `enqueueJob(executor, job)` inside their own transaction (or on the root handle).
Workers use a `JobQueue` (claim, extend, complete, fail) whose Postgres implementation claims with
`FOR UPDATE SKIP LOCKED` and then holds a committed, expiring claim (`visible_at`, `claim_token`)
rather than an open transaction; failures back off with jitter and end `dead`. `startJobWorker` runs
handlers with concurrency, heartbeats, a handler time limit and claim backoff. `defineJobKind` gives
each kind one typed payload definition in `packages/db`. `InMemoryJobQueue` moves to
`@open-sirius/db/testing`, proven equal to Postgres by `jobQueueContract`. No app changes behavior.
Research: [research.md](research.md).

## Technical Context

**Language/Version**: TypeScript on Bun (version pinned by R0.1 in the root `package.json`).

**Primary Dependencies**: R0.3's stack only: `drizzle-orm` (`drizzle-orm/bun-sql`) and `drizzle-kit`
from the root catalog, `Bun.sql`. No new package dependency (`defineJobKind` takes any object with
`parse`, so no Zod dependency in `packages/db`).

**Storage**: Postgres 17 (Compose `core`). New state: the `jobs` table. Its ARCHITECTURE.md State and
counters row ("Job table") already exists; task T034 lists its processing fields there
([data-model.md](data-model.md)).

**Testing**: `bun:test`. Unit (no database): validation and kind pattern, backoff ranges, the worker
loop with a scripted `JobQueue`, fake `sleep` and `now`, `jobQueueContract` against
`InMemoryJobQueue`, schema check constraints in the generated migration, a type-level test. Integration
(`*.integration.test.ts`, `core` profile, one temporary database per `describe` through R0.3's
`createTestDatabase`): `jobQueueContract` against Postgres, atomic enqueue, key dedupe under
concurrency, 1,000 jobs across four loops, crash recovery, retries to dead, handler timeout, database
outage and recovery. Contract: `jobQueueContract` in `@open-sirius/db/testing`. No golden fixtures.

**Target Platform**: Bun on macOS and Linux; GitHub-hosted Linux CI (R0.1).

**Project Type**: library additions to one package in the Bun monorepo.

**Performance Goals**: an idle worker loop picks up a committed job < 2 s (SC-002); 1,000 jobs through
four loops complete in one integration test (SC-001). Capacity limit stays ADR 0004's "hundreds of
jobs per second".

**Constraints**:
- **Latency budget (Principle I):** no per-request code changes; no change to the direct-sold, RTB,
  beacon or SSAI budgets. Hot-path apps never import `packages/db` (R0.3's boundary check). Control
  plane: enqueue adds one or two statements to the caller's transaction
  ([research.md R10](research.md#r10-latency-budget-principle-i)).
- **Failure behavior (Principle VI):** Postgres slow or down for producers, queue operations and the
  worker loop, in [research.md R9](research.md#r9-failure-behavior-of-new-dependencies-principle-vi);
  follows the existing failure-policy row "Postgres"; no new row.
- Queue operations: `lock_timeout` 5 s and `statement_timeout` 5 s per transaction. Visibility timeout
  default 60 s (1 s–1 h), extended every third. Handler limit 15 min. Retry backoff 10 s doubling to
  1 h with equal jitter. Claim-failure backoff 1 s doubling to 30 s.
- Every time comparison on the database server's clock.
- No payloads, results or credentials in logs; last error truncated to 2,048 characters.
- Budget enforcement: not affected (no spend, cap, billing or event code; constitution II).

**Scale/Scope**: one package (~8 source files, ~8 test files), one migration, doc updates in 5 files.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design: still passes.*

| Principle | Check | Result |
|---|---|---|
| I. Hot Path Stays Hot | No per-request code; budget statement: no change to any budget. `ad-server`, `rtb-gateway`, `tracker` never depend on `packages/db` (R0.3 check, unchanged) | Pass |
| II. Impressions Are the Source of Truth | No spend, cap, billing, `burl` or event code. The daily close (R2.5) will run as a job, but what it counts is R2.5's concern; no budget enforcement added or claimed | Pass (not affected) |
| III. One Writer per Piece of State | Job rows: each kind has one producer app, which only inserts (`enqueueJob`); workers change only processing fields through `JobQueue` ([data-model.md](data-model.md#writers-constitution-iii)). Matches the existing State and counters row; T034 lists the processing fields there. No Kafka topic or producer | Pass |
| IV. Pure Core, Thin Apps | No pure package touched. `packages/db` stays an I/O package with side-effect-free imports; validation and backoff are pure functions inside it. No new package edge; no app changes | Pass |
| V. Contracts Before Code | Drafted with home `packages/db`: [contracts/jobs-table.md](contracts/jobs-table.md) and [contracts/job-queue-api.md](contracts/job-queue-api.md); Design It Twice D1–D4 in research.md; tasks T007–T021 move them home. Contract test `jobQueueContract` lives in the home and runs against both implementations; R2.5, R4.1 and R5.4 run it (or the double it checks) on their sides. R0.3's contracts (`Database`, `Db`, `DbTransaction`, `isDbUnavailable`, `PollerLog`, `createTestDatabase`) are reused, not redefined | Pass |
| VI. Stated Failure Behavior | Postgres slow and down stated for every caller (research.md R9, spec Edge Cases), following the "Postgres" failure-policy row. Nothing per request, so no circuit breaker required; every queue operation has explicit time limits | Pass |
| VII. Replace Mocks, Never Extend Them | The one marker, `MOCK(R0.4)` on `InMemoryJobQueue` in `packages/db/src/index.ts`, is removed and the class moves to the `testing` export (T022, T036 grep). No mock behavior is added; the contract test and fixtures are test-only exports. Other markers that mention jobs (`MOCK(R4.1)`, `MOCK(R0.5, R4.1)` in `apps/media-worker`) belong to other entries and stay. Done only when SC pass against `core` (T037) | Pass |
| Technology Constraints | Drizzle over `Bun.sql` per ADR 0007 (R0.3); no new dependency, engine or Compose service; Inngest/Temporal not adopted (ADR 0004) | Pass |
| Development Workflow | Implements exactly R0.4 and names it first in the spec Input; integration tests named `*.integration.test.ts`; ROADMAP status tasks T002 and T038 | Pass |

## Project Structure

### Documentation (this feature)

```text
specs/004-job-table/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── jobs-table.md
│   └── job-queue-api.md
├── checklists/requirements.md
└── tasks.md
```

### Source Code (repository root)

```text
packages/db/
├── migrations/NNNN_jobs.sql          # generated by `bun run db:generate --name jobs` (+ meta/)
├── CLAUDE.md                         # updated agent notes
└── src/
    ├── index.ts                      # header; re-exports jobs API; old JobQueue/Job/InMemoryJobQueue removed
    ├── schema/index.ts               # + export jobs
    ├── schema/jobs.ts                # jobs table, checks, indexes (uses JOB_KIND_PATTERN source)
    ├── jobs/limits.ts                # JOB_KIND_PATTERN, JOB_LIMITS (pure)
    ├── jobs/errors.ts                # JobValidationError, JobClaimLostError, PermanentJobError, JobTimeoutError
    ├── jobs/validate.ts              # validateNewJob, validateResult, truncateError (pure)
    ├── jobs/backoff.ts               # BackoffPolicy, DEFAULT_BACKOFF, backoffDelayMs (pure)
    ├── jobs/kind.ts                  # JobKind, defineJobKind
    ├── jobs/types.ts                 # JobState, Job, ClaimedJob, ClaimOptions, ClaimResult, FailOptions, FailResult, JobQueue
    ├── jobs/enqueue.ts               # DbExecutor, NewJob, EnqueueResult, enqueueJob
    ├── jobs/postgres-queue.ts        # postgresJobQueue
    ├── jobs/worker.ts                # startJobWorker, JobWorkerOptions, JobHandler, JobWorker
    ├── jobs/kinds/                   # empty in R0.4 (README line in CLAUDE.md); R2.5, R4.1, R5.4 add kinds
    ├── testing/index.ts              # + InMemoryJobQueue, jobQueueContract, JobQueueFixture, JobInspection, postgresJobQueueFixture
    ├── testing/in-memory-job-queue.ts
    ├── testing/job-queue.contract.ts
    ├── testing/postgres-job-fixture.ts
    ├── jobs/validate.test.ts
    ├── jobs/backoff.test.ts
    ├── jobs/kind.test.ts
    ├── jobs/worker.test.ts
    ├── jobs/jobs.types.test.ts
    ├── jobs/jobs.schema.test.ts
    ├── jobs/job-queue.contract.test.ts   # contract against InMemoryJobQueue
    ├── jobs/jobs.integration.test.ts     # contract against Postgres + concurrency, failures, recovery
    └── index.test.ts                 # job-queue test removed; asserts InMemoryJobQueue not exported
docs/testing.md, docs/capabilities.md, ARCHITECTURE.md (State row notes), packages/db/package.json
(description), ROADMAP.md (status)
```

**Structure Decision**: everything lives in its Principle V home, `packages/db`, under `src/jobs/` next
to R0.3's outbox files; the table under `src/schema/` as R0.3 requires. Test-only code sits under
`src/testing/` behind the existing `./testing` export, so R0.3's boundary check covers it. No app,
Compose or CI file changes.

## Phase 0 and Phase 1 outputs

- [research.md](research.md): R1–R10 and Design It Twice D1–D4.
- [data-model.md](data-model.md): the `jobs` table, transitions and writers.
- [contracts/](contracts/): the table and its queries; the package API and test-only export.
- [quickstart.md](quickstart.md): validation run for every story and success criterion.

## Notes for later entries

- **R4.1:** define `media.transcode` in `packages/db/src/jobs/kinds/transcode.ts` with
  `defineJobKind`; `campaign-api` calls `enqueueJob(tx, { kind: transcodeJob, payload, key: <creative
  id + source version> })` in the creative's transaction; `media-worker` calls `startJobWorker` from
  `start()` with a visibility timeout that fits a heartbeat interval and a handler limit that fits the
  longest transcode; rendition paths deterministic (at-least-once); remove its `MOCK(R4.1)` markers there.
  Run `jobQueueContract` unchanged; the worker's own tests use `InMemoryJobQueue`.
- **R2.5:** define `billing.close_day`; key `<account id>:<billing day>` makes scheduling from every
  `billing` instance safe; set `maxAttempts` and backoff for ClickHouse outages (failure policy: "the
  billing close retries later").
- **R5.4:** define `onboarding.backfill` and `onboarding.sync`; long backfills should checkpoint in their
  own state and rely on `extend` through the loop; if they become long multi-step workflows with human
  gates, ADR 0004's revisit clause (Temporal or Inngest) applies.
- **R0.7 or consumers:** metrics for queued age and dead count per kind, and an alert on dead jobs, use
  the log lines in [job-queue-api.md](contracts/job-queue-api.md) as the starting point.
