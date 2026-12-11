---

description: "Task list for R0.3 Postgres foundation"
---

# Tasks: Postgres foundation

**Input**: Design documents from `/specs/003-postgres-foundation/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: Required (docs/testing.md: a change that reads or writes Postgres needs integration tests;
a new contract needs a contract test in its home). Unit tests run with `bun test` and need no database;
integration tests are `*.integration.test.ts`, run with `bun run test:integration` (R0.1) against the
`core` profile, each in its own temporary database. Write each test with or before the code it checks.

**Organization**: by user story (spec.md). All paths are from the repository root.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: US1–US4 from spec.md

## Phase 1: Setup

- [ ] T001 Confirm R0.1 is done (ROADMAP.md status `done`): root `bunfig.toml` excludes
  `**/*.integration.test.ts`, `bun run test:integration` exists, and `bun run infra:up` waits until
  healthy (specs/001-test-and-ci-harness/contracts/test-commands-and-ci.md); stop and report if not
- [ ] T002 In ROADMAP.md set R0.3 **Status** to `in-progress` and **Spec** to
  `specs/003-postgres-foundation/`, then run `bun run roadmap:graph`
- [ ] T003 Run `grep -rn "MOCK(R0.3" apps packages` and record the result in the PR description
  (expected: one marker, `packages/db/src/index.ts` on `InMemoryOutbox`); any other hit gets a removal
  task before T041
- [ ] T004 Add `"drizzle-orm": "^0.45.4"` and `"drizzle-kit": "^0.31.11"` to the root `package.json`
  catalog (research.md R1; re-check the npm `latest` dist-tags and keep the ORM/kit pair matched). In
  `packages/db/package.json`: dependencies `"drizzle-orm": "catalog:"` and
  `"@open-sirius/config": "workspace:*"`; devDependency `"drizzle-kit": "catalog:"`; script
  `"generate": "drizzle-kit generate"`; exports `{ ".": "./src/index.ts", "./testing": "./src/testing/index.ts" }`
  (contracts/db-package-api.md). Run `bun install` and commit `bun.lock`
- [ ] T005 Spike the **verify** items in research.md against the `core` Postgres with a throwaway script
  in a scratch directory outside the repository: `drizzle-orm/bun-sql` transactions, `jsonb` round trip,
  `.for("update", { skipLocked: true })`, `SET LOCAL lock_timeout` and
  `idle_in_transaction_session_timeout` inside `db.transaction`, `sql.reserve()`, Bun.sql option names
  and units, the Bun.sql error `code` for refused / closed / timeout / authentication, whether `Db` is
  assignable to `DbTransaction`, `bun x --bun drizzle-kit generate` running without a database, and extra arguments reaching it through
  `bun run --cwd packages/db generate <args>`.
  Record each outcome in research.md (verify → verified, or the fallback taken per R1)

## Phase 2: Foundational (blocks every story)

- [ ] T006 [P] Create `packages/db/src/errors.ts`: `DbUnavailableError` (`code: "DB_UNAVAILABLE"`,
  `address`, `cause`), `isDbUnavailable()` with the error codes found in T005, `redactUrl()`
  (contracts/db-package-api.md; research.md R3; FR-004, FR-005)
- [ ] T007 [P] Create `packages/db/src/errors.test.ts`: `redactUrl` drops the password and keeps user,
  host, port and database (with and without a password, URL-encoded passwords, missing port);
  `isDbUnavailable` is true for each connection code from T005 and for `DbUnavailableError`, false for a
  syntax error and for a non-Error value; `DbUnavailableError.message` never contains the password
- [ ] T008 Create `packages/db/src/database.ts`: `Db`, `DbTransaction`, `DatabaseOptions`, `Database`,
  `createDatabase()` with defaults 10 connections, 5 s connect, 30 s idle (milliseconds converted to
  Bun.sql's units per T005), `ping(timeoutMs = 5_000)` (`select 1` raced against a timer, failures
  wrapped in `DbUnavailableError` with the redacted address), idempotent `close()`; no connection or
  environment read before the first query (FR-001–FR-003; research.md R2)
- [ ] T009 [P] Create `packages/db/src/schema/outbox.ts` with the `outbox` table, one column per
  data-model.md field: `Outbox.id`, `Outbox.aggregate`, `Outbox.aggregateId`, `Outbox.type`,
  `Outbox.payload`, `Outbox.createdAt`, `Outbox.processedAt`, the three non-empty checks and
  `outbox_pending_idx` (data-model.md; contracts/outbox-table.md). Create `packages/db/src/schema/index.ts`
  re-exporting every table
- [ ] T010 Create `packages/db/drizzle.config.ts` (dialect `postgresql`, schema `./src/schema/index.ts`,
  out `./migrations`); run `bun run --cwd packages/db generate --name outbox`; check
  `packages/db/migrations/0000_outbox.sql` matches the expected DDL in contracts/outbox-table.md
  (formatting aside) and commit it with `migrations/meta/`
- [ ] T011 Create `packages/db/src/migrate.ts`: `MIGRATION_LOCK_KEY` (fixed `bigint`, commented),
  `migrate(database, { migrationsFolder })` defaulting to `packages/db/migrations` resolved from
  `import.meta.dir`: reserve a connection, `pg_advisory_lock`, run Drizzle's `bun-sql` migrator, count
  applied rows in `drizzle.__drizzle_migrations` before and after, `pg_advisory_unlock` and release in
  `finally`; connection failures become `DbUnavailableError` (FR-008–FR-010; research.md R4, D3;
  data-model.md "Migration history")
- [ ] T012 Create `packages/db/src/testing/test-database.ts`: `TEST_DATABASE_PREFIX = "sirius_test_"`,
  `createTestDatabase()` (reads `DATABASE_URL`, creates `sirius_test_<epochMs>_<random>`, migrates it,
  returns the `Database` plus `url` and `drop()` using `DROP DATABASE … WITH (FORCE)`; option
  `migrate: false` skips migrating; the first call in a process runs `dropStaleTestDatabases()` once),
  `dropStaleTestDatabases(olderThanMs = 3_600_000)` (FR-028; research.md R7)
- [ ] T013 Create `packages/db/src/testing/index.ts` exporting the testing API as it lands (starts with
  T012's functions)

**Checkpoint**: `bun run typecheck` passes; `bun test packages/db` passes with Postgres stopped.

## Phase 3: User Story 1 - One way to reach Postgres (P1) MVP

**Goal**: a database handle with typed access, a bounded reachability check and clean close.

**Independent Test**: quickstart.md step 3 (handle cases) and the closed-port case.

- [ ] T014 [P] [US1] Create `packages/db/src/database.test.ts` (unit, no database): importing
  `@open-sirius/db` and `@open-sirius/db/testing` with `DATABASE_URL` unset does not throw;
  `createDatabase({ url: "postgres://u:p@127.0.0.1:1/x" })` returns without connecting; `close()` twice
  resolves (FR-003)
- [ ] T015 [P] [US1] Create `packages/db/src/database.integration.test.ts` (own temporary database):
  `ping()` resolves in < 1 s; a query on `outbox` through `database.db` type-checks and runs;
  `ping()` against `127.0.0.1:1` rejects with `DbUnavailableError` in < 6 s and its message has neither
  the password nor `:p@`; a handle is closed and the test process exits without open handles;
  `dropStaleTestDatabases()` drops a `sirius_test_<old epoch>_x` database created by the test and keeps a
  fresh one (spec US1 scenarios 1–4; SC-005; FR-028)
- [ ] T016 [US1] Rewrite `packages/db/src/index.ts`: keep the TSDoc header format (purpose,
  `Pure: no (Postgres)`, `Contract home for: Postgres tables, outbox and job payloads`, `Roadmap:`),
  re-export `schema`, `outbox`, `database.ts`, `errors.ts` and `migrate.ts`; keep `JobState`, `Job`,
  `JobQueue` and `InMemoryJobQueue` with its `MOCK(R0.4)` marker unchanged

**Checkpoint**: US1 passes on its own.

## Phase 4: User Story 2 - Evolve the schema through migrations (P1)

**Goal**: one command to generate, one to apply; idempotent, lock-serialised, drift- and order-checked.

**Independent Test**: quickstart.md steps 1 (drift) and 2.

- [ ] T017 [US2] Create `packages/db/src/cli/migrate.ts` (reads `DATABASE_URL` through `env()` from
  `@open-sirius/config`, runs `migrate`, prints `applied N migrations`, exits 1 printing the redacted
  address or the database error, always closes) and add root scripts
  `"db:migrate": "bun packages/db/src/cli/migrate.ts"` and
  `"db:generate": "bun run --cwd packages/db generate"` to `package.json` (contracts/db-package-api.md
  "Repository commands"; FR-007, FR-008, FR-014). Check once that `bun run db:generate --custom --name probe`
  creates an empty SQL file and journal entry for a hand-written migration (FR-013), then delete both
- [ ] T018 [P] [US2] Create `packages/db/src/migrations.test.ts` (unit, no database, 30 s timeout):
  drift check: copy `packages/db/migrations` to a temp dir, run `drizzle-kit generate` with `--out` there,
  fail if a new `.sql` file appears with "schema and migrations disagree: run `bun run db:generate` and
  commit the result" (FR-011); order check: `meta/_journal.json` `entries[].when` strictly increasing in
  `idx` order and each entry's SQL file exists (FR-012); every file under `migrations/*.sql` is in the
  journal
- [ ] T019 [US2] Create `packages/db/src/migrate.integration.test.ts`: on a fresh temporary database
  created without migrating, `migrate` applies every journal entry and a second call applies 0; two
  concurrent `migrate` calls on another fresh database both succeed with total applied = journal length;
  a temp migrations folder with a valid migration plus a failing hand-written one rolls back both
  (neither table exists, history unchanged); `bun run db:migrate` with
  `DATABASE_URL=postgres://sirius:secret@127.0.0.1:1/sirius` exits non-zero in < 6 s and its output
  contains neither `secret` nor `:secret@`; time from empty to migrated < 10 s (spec US2 scenarios 1–4
  and 6; SC-001, SC-005). Uses `createTestDatabase({ migrate: false })` (contracts/db-package-api.md)

**Checkpoint**: US2 passes on its own; `bun run db:migrate` works against the local stack.

## Phase 5: User Story 3 - Publish changes reliably through the outbox (P1)

**Goal**: atomic append; claim–handle–mark in one transaction; a poller with capped backoff.

**Independent Test**: quickstart.md step 3 (outbox cases).

- [ ] T020 [US3] Create `packages/db/src/outbox.ts`: `OutboxRow`, `NewOutboxRow` (unchanged shape),
  `appendOutbox(tx: DbTransaction, row)` (rejects non-JSON payloads naming the field, per data-model.md
  `Outbox.payload`, and empty `aggregate`, `aggregateId` or `type` before the insert, per data-model.md
  `Outbox.aggregate`, `Outbox.aggregateId`, `Outbox.type`), `OutboxHandler`, `OutboxSource`, `postgresOutbox(database, { claimTimeoutMs = 30_000,
  lockTimeoutMs = 5_000 })` running the claim and mark queries of contracts/outbox-table.md in one
  transaction and mapping rows to `OutboxRow` (`createdAt` ISO 8601, per data-model.md `Outbox.createdAt`;
  `processed_at` set per `Outbox.processedAt`) (FR-015–FR-019, FR-023; research.md R5, D1, D2);
  re-export from `packages/db/src/index.ts`
- [ ] T021 [US3] Create `packages/db/src/poller.ts`: `PollerLog`, `OutboxPollerOptions`, `OutboxPoller`,
  `startOutboxPoller()` with immediate re-drain on a full batch, `intervalMs` wait otherwise, backoff
  `min(maxBackoffMs, 1_000 · 2^(failures−1))` reset on success, the log lines in contracts/db-package-api.md,
  abortable default `sleep`, and `stop()` that resolves after the in-flight drain (FR-020–FR-022;
  research.md R6); re-export from `packages/db/src/index.ts`
- [ ] T022 [P] [US3] Create `packages/db/src/poller.test.ts` (unit, fake `sleep` and a scripted
  `OutboxSource`): full batch re-drains without sleeping; partial and empty batches sleep `intervalMs`;
  consecutive failures sleep 1, 2, 4, 8, 16, 30, 30 s and reset after a success; each failure logs `warn`
  with `err`, `message`, `failures`, `backoffMs` and no URL; `stop()` during a slow drain resolves only after
  it; `stop()` during a sleep resolves at once; no timer exists before `startOutboxPoller` is called
  (spec US3 scenarios 4, 7–9)
- [ ] T023 [P] [US3] Create `packages/db/src/outbox.types.test.ts`: `// @ts-expect-error` on
  `appendOutbox(database.db, row)` and a valid call inside `database.db.transaction` (checked by
  `bun run typecheck`; FR-016). If T005 found `Db` assignable to `DbTransaction`, implement the branded
  wrapper from research.md R8 first in `packages/db/src/outbox.ts`
- [ ] T024 [US3] Create `packages/db/src/testing/outbox.contract.ts` with
  `outboxSourceContract(name, make)` registering the cases in research.md R7 against the guarantees in
  contracts/outbox-table.md, including rejection of empty `aggregate`, `aggregateId` and `type`
  (data-model.md `Outbox.aggregate`, `Outbox.aggregateId`, `Outbox.type`); export it and `OutboxFixture` from `packages/db/src/testing/index.ts`
  (FR-025)
- [ ] T025 [US3] Create `packages/db/src/outbox.integration.test.ts` (own temporary database per
  `describe`): run `outboxSourceContract("postgres", …)` with a fixture whose `append` commits through
  `appendOutbox` in a transaction; append in a committed vs a rolled-back transaction (only the committed
  row is claimable); 1,000 rows and two pollers with `batchSize` 50 each handled exactly once and never
  held by both (SC-002); a handler that throws once sees the same rows again and none were marked by the
  failed attempt (SC-003); `pg_terminate_backend` of the claiming connection mid-handler makes the rows
  claimable again (US3 scenario 5); a handler slower than `claimTimeoutMs: 1_000` leaves rows unprocessed
  (US3 scenario 6); a non-JSON payload throws and the transaction rolls back; a poller keeps running
  while the database refuses connections (`ALTER DATABASE … ALLOW_CONNECTIONS false` plus
  `pg_terminate_backend`) and handles a new row within 31 s after `ALLOW_CONNECTIONS true` (SC-006); one
  committed row reaches the handler in < 2 s (SC-004)

**Checkpoint**: US3 passes on its own against `core`.

## Phase 6: User Story 4 - Test doubles out of production code (P2)

**Goal**: `InMemoryOutbox` only in `@open-sirius/db/testing`, proven equivalent by the contract test;
boundaries enforced.

**Independent Test**: quickstart.md steps 1 and 4.

- [ ] T026 [US4] Move `InMemoryOutbox` from `packages/db/src/index.ts` to
  `packages/db/src/testing/in-memory-outbox.ts`, reimplemented on `OutboxSource` (`append`, `drain` with
  rollback on handler error, `rows` inspection, the same payload and non-empty checks as `appendOutbox`); delete its
  `MOCK(R0.3)` marker, the old `Outbox` interface and `OUTBOX_CLAIM_SQL` from `packages/db/src/index.ts`;
  export it from `packages/db/src/testing/index.ts` (FR-024, FR-029; constitution VII)
- [ ] T027 [P] [US4] Create `packages/db/src/outbox.contract.test.ts` running
  `outboxSourceContract("in-memory", …)` against `InMemoryOutbox` in the unit run (FR-025)
- [ ] T028 [P] [US4] Update `packages/db/src/index.test.ts`: remove the in-memory outbox test (now
  covered by T027), keep the job-queue test, and add a check that `InMemoryOutbox` is not an export of
  `@open-sirius/db` (spec US4 scenario 1)
- [ ] T029 [P] [US4] Create `packages/db/src/boundaries.test.ts` (research.md R8): no non-test file under
  `apps/*/src` or `packages/*/src` (excluding `packages/db/src/testing/`) imports `@open-sirius/db/testing`,
  failing with the file path (FR-026); `apps/ad-server`, `apps/rtb-gateway` and `apps/tracker`
  `package.json` declare neither `@open-sirius/db` nor `drizzle-orm` (FR-027; constitution I); no
  workspace `package.json` declares `pg`, `postgres` or `@types/pg` (FR-006); no non-test file under
  `apps/*/src` imports `migrate` from `@open-sirius/db` (FR-014)

**Checkpoint**: all four stories pass; `bun test` passes with Postgres stopped.

## Phase 7: Polish and cross-cutting

- [ ] T030 [P] Rewrite `packages/db/CLAUDE.md`: what exists now (factory, schema folder, migrations,
  outbox producer and consumer, poller, `testing` export); rules: one schema folder, generate then commit,
  migrations append-only and forward-only, no migrate on app startup, `appendOutbox` only inside the
  producer's transaction, consumers touch only `processed_at`, `drain` is at-least-once so handlers are
  idempotent; commands `bun run db:generate`, `bun run db:migrate`; R0.4, R0.8, R1.1, R1.3 pointers from
  plan.md "Notes for later entries" (FR-030)
- [ ] T031 [P] Update the `packages/db/package.json` `description` and the `packages/db/src/index.ts`
  TSDoc header (drop "later the Drizzle schemas…"; `Roadmap:` keeps R0.4, R0.8, R1.1, R2.5, R4.1, R5.3)
- [ ] T032 [P] Update docs/development.md: `DATABASE_URL` row "First read by" R0.3 (`bun run db:migrate`
  and integration tests); the setup steps add `bun run db:migrate` after `bun run infra:up`; note the
  `sirius` user creates `sirius_test_*` databases during integration tests (FR-030)
- [ ] T033 [P] Update docs/testing.md: integration tests that touch Postgres use `createTestDatabase()`
  from `@open-sirius/db/testing`; "Test doubles" now says `InMemoryOutbox` lives in
  `@open-sirius/db/testing`; contract tests example names `outboxSourceContract` (FR-030)
- [ ] T034 [P] Update the root CLAUDE.md Commands block with `bun run db:migrate` and `bun run db:generate`
- [ ] T035 [P] Update the `DATABASE_URL` comment in `.env.example` (read from R0.3 by `db:migrate` and
  integration tests)
- [ ] T036 [P] Add a docs/capabilities.md open-risk row: Drizzle over `Bun.sql` (`drizzle-orm/bun-sql`)
  is less used than its Node drivers; check: R0.3 integration tests on each Bun or Drizzle upgrade;
  fallback per research.md R1 (and record any workaround found in T005) (FR-030)
- [ ] T037 Add an ARCHITECTURE.md State and counters row: "Schema migration history | `bun run db:migrate`
  (`migrate()` in `packages/db`; tests through `createTestDatabase`) | Postgres `drizzle.__drizzle_migrations`
  | No app writes it; apps never migrate on startup" (constitution III; data-model.md "Migration history"; FR-030)
- [ ] T038 Run `grep -rn "InMemoryOutbox\|OUTBOX_CLAIM_SQL\|markDone" --include=*.md --include=*.ts . --exclude-dir=node_modules --exclude-dir=specs`
  and fix every stale reference (READMEs, CLAUDE.md files, docs) to the new names
- [ ] T039 Re-check the apps that name `packages/db` in their docs (`apps/campaign-api`, `apps/snapshot-builder`,
  `apps/media-worker`, `apps/billing`, `apps/onboarding`) for wording that contradicts this entry; they keep
  their own markers (`MOCK(R1.1)`, `MOCK(R1.3)`, …) and change no code here
- [ ] T040 Run the unit gates: `bun run typecheck`, `bun test` (with the `core` profile stopped), `bun run roadmap:graph --check`
- [ ] T041 Run `grep -rn "MOCK(R0.3" apps packages`; expect no output (SC-008)
- [ ] T042 Start `core` (`bun run infra:up`), run `bun run db:migrate` twice and
  `bun run test:integration`, and walk quickstart.md steps 1–4; all success criteria SC-001–SC-009 pass
  against the `core` profile (constitution VII)
- [ ] T043 In ROADMAP.md set R0.3 **Status** to `done` once `/speckit-converge` finds nothing left, then run
  `bun run roadmap:graph`

## Dependencies and execution order

- Phase 1 → Phase 2 → stories. T005's findings feed T006, T008, T011, T020 and T023.
- US1 (T014–T016) first: it is the MVP and its export rewrite (T016) is where later re-exports land.
- US2 (T017–T019) needs T011. US3 (T020–T025) needs T008–T013. US4 (T026–T029) needs T020 and T024.
- US2 and US3 can proceed in parallel after Phase 2.
- Polish after all stories; T040–T043 last, in order.

## Parallel examples

- Phase 2: T006 + T007 + T009 together, then T008, T010, T011, T012, T013.
- US3: T022 + T023 alongside T020/T021 once the interfaces exist; T025 after T024.
- US4: T027 + T028 + T029 together after T026.
- Polish: T030–T036 together.

## Implementation strategy

1. MVP: Phases 1–3 (a handle any later entry can use) with the first migration in place.
2. US2: commands and checks, so R0.4 and R0.8 can add tables.
3. US3: the outbox both sides need (R1.1, R1.3).
4. US4: move the double, enforce boundaries.
5. Polish, gates, roadmap status.
