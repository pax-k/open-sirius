# Feature Specification: Postgres foundation

**Feature Branch**: `003-postgres-foundation`

**Created**: 2026-12-11

**Status**: Draft

**Input**: User description: "R0.3: Postgres foundation. One way to reach and migrate Postgres. In: Drizzle over `Bun.sql` in `packages/db`, migrations, the outbox table and its `SKIP LOCKED` poller (`InMemoryOutbox` moves to the `testing` export)"

## Context

Postgres is the control plane's source of truth ([ARCHITECTURE.md: Infrastructure](../../ARCHITECTURE.md#infrastructure-docker-compose),
first needed by R0.3). Today nothing connects to it: `packages/db` holds an `Outbox` interface, a
reference claim query and an `InMemoryOutbox` test double in its main export (`MOCK(R0.3)`). Every
later entry that stores control-plane data builds on this one: R0.4 (job table), R0.5 (readiness),
R0.8 (Better Auth tables, which go into these migrations per
[ADR 0011](../../docs/adr/0011-better-auth-for-control-plane.md)), R1.1 (campaign model plus outbox
row in the same transaction) and R1.3 (`snapshot-builder` polling the outbox,
[ADR 0004](../../docs/adr/0004-postgres-outbox-and-job-table.md)).

This entry delivers a library and two commands; it changes no app behavior. The people served are
the contributors and coding agents who build those entries, and the operator who prepares a database
for the apps to run against.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - One way to reach Postgres (Priority: P1)

A contributor building a control-plane feature opens a database handle from the configured
connection address and gets typed access to every table the platform defines. If Postgres is down or
the address is wrong, they get a clear, bounded failure that names the database host (never the
password), instead of a hang.

**Why this priority**: R0.4, R0.5, R0.8 and R1.1 all need a database handle; without one shared way
to reach Postgres each would invent its own.

**Independent Test**: With the `core` profile up, open a handle from the example environment, run a
trivial query and a check that reports the database reachable; point it at a closed port and see the
check fail within its time limit with a message that names the host and not the password.

**Acceptance Scenarios**:

1. **Given** the `core` profile is up and the example environment is loaded, **When** a contributor
   opens a database handle and asks whether the database is reachable, **Then** the answer is yes
   within 1 second.
2. **Given** the connection address points at a port where nothing listens, **When** the reachability
   check runs, **Then** it fails within its time limit (5 seconds by default) with an error that is
   recognisable as "database unavailable", names the host, port and database, and contains no
   password.
3. **Given** a handle is open, **When** the contributor closes it, **Then** its connections are
   released and the process can exit without waiting on open sockets.
4. **Given** any module of the database package is imported, **When** nothing has been called yet,
   **Then** no connection is opened and no timer is started.

---

### User Story 2 - Evolve the schema through migrations (Priority: P1)

A contributor adds or changes a table by editing its definition in one place, generates the matching
migration file with one command and commits both. An operator (or a test, or CI) brings any database
up to date with one command. Applying is safe to repeat and safe to run twice at the same time. If a
table definition and the committed migrations disagree, the unit tests fail and say so.

**Why this priority**: The outbox table (User Story 3), the job table (R0.4) and the auth tables (R0.8)
all arrive as migrations; the mechanism has to exist first and has to be hard to misuse.

**Independent Test**: Create an empty database, run the migrate command, see the outbox table exist;
run it again and see nothing applied; change a table definition without generating and see the unit
tests fail naming the drift.

**Acceptance Scenarios**:

1. **Given** an empty database, **When** the migrate command runs, **Then** every committed migration is
   applied in order, all pending ones in a single transaction, and the command reports how many were
   applied.
2. **Given** a database that is already up to date, **When** the migrate command runs again, **Then** it
   applies nothing and succeeds.
3. **Given** two migrate commands start at the same moment against the same database, **When** both
   finish, **Then** each migration was applied exactly once and both succeed.
4. **Given** a migration fails part-way (for example a statement errors), **When** the command exits,
   **Then** it exits non-zero with the database's error, every migration pending in that run is rolled
   back, and the database is exactly as it was before the run (migrations applied by earlier runs stay
   applied).
5. **Given** a table definition was changed and no migration was generated, **When** the unit tests run,
   **Then** a check fails and says the schema and the committed migrations disagree and which command
   to run.
6. **Given** Postgres is down, **When** the migrate command runs, **Then** it fails within its time limit
   with the "database unavailable" error and a non-zero exit code, without a password in its output.

---

### User Story 3 - Publish changes reliably through the outbox (Priority: P1)

A producer (from R1.1, `campaign-api`) records a change and its outbox row in the same transaction,
so either both are saved or neither is. A consumer (from R1.3, `snapshot-builder`) runs a poller that
repeatedly claims a batch of unprocessed rows, hands them to its handler and marks them processed
only if the handler succeeds. Two pollers never get the same row at the same time; a poller that
crashes or fails leaves its rows for the next attempt; a poller keeps retrying while Postgres is down
and resumes on its own when Postgres is back.

**Why this priority**: The outbox is the only path from control-plane changes to the hot path
(constitution III, ADR 0004). R1.1 and R1.3 both depend on it.

**Independent Test**: In a fresh database, append rows inside a transaction and roll one transaction
back; start two pollers and see every committed row handled exactly once and the rolled-back row never;
make the handler fail once and see the batch handled again.

**Acceptance Scenarios**:

1. **Given** a producer appends an outbox row inside a transaction that also writes other data,
   **When** the transaction commits, **Then** the row is visible to pollers; **When** it rolls back
   instead, **Then** no row exists.
2. **Given** unprocessed rows exist, **When** a poller claims a batch, **Then** it receives at most the
   batch size, in ascending row order among the rows it can claim, and after its handler succeeds those
   rows are marked processed and are never claimed again.
3. **Given** two pollers run against the same table at the same time, **When** both claim, **Then** no row
   is held by both, and every committed row is eventually handled by one of them.
4. **Given** the handler fails (throws) for a batch, **When** the poller continues, **Then** none of that
   batch is marked processed, the failure is logged without credentials, and the same rows are offered
   again after a backoff.
5. **Given** a poller's process dies or its connection drops while it holds a batch, **When** another
   poller (or the restarted one) claims, **Then** those rows are offered again.
6. **Given** a handler runs longer than the claim time limit, **When** the limit passes, **Then** the claim
   is abandoned, the rows are not marked processed, and they are offered again.
7. **Given** Postgres goes down while a poller runs, **When** it comes back, **Then** the poller resumes
   without a restart, having waited with a growing delay capped at 30 seconds between attempts.
8. **Given** a running poller, **When** it is stopped, **Then** no new batch is claimed, the batch in
   progress either completes or is rolled back, and stopping resolves only after that.
9. **Given** the backlog is larger than one batch, **When** the poller runs, **Then** it claims the next
   batch immediately instead of waiting a full polling interval.

---

### User Story 4 - Test doubles out of production code (Priority: P2)

A contributor writing unit tests for a future producer or consumer uses an in-memory outbox from the
database package's test-only entry point. It behaves like the real one on every rule the shared
outbox contract test checks, because the same contract test runs against both. Production code cannot
import it unnoticed.

**Why this priority**: Constitution VII requires the move; it is P2 because nothing in production
imports the double today, so the risk it removes is future, not current.

**Independent Test**: Run the unit tests and see the contract test pass against the in-memory outbox;
run the integration tests and see the same contract test pass against Postgres; add an import of the
test-only entry point to an app's production source and see a unit check fail naming the file.

**Acceptance Scenarios**:

1. **Given** the package's main entry point, **When** its exports are listed, **Then** the in-memory
   outbox is not among them, and it is available from the test-only entry point.
2. **Given** the shared outbox contract test, **When** it runs against the in-memory outbox (unit run) and
   against Postgres (integration run), **Then** both pass.
3. **Given** a non-test source file in any app or package imports the test-only entry point, **When** the
   unit tests run, **Then** a check fails naming that file.
4. **Given** a hot-path app (`ad-server`, `rtb-gateway`, `tracker`) declares the database package as a
   dependency, **When** the unit tests run, **Then** a check fails naming the app.
5. **Given** an integration test needs its own database, **When** it asks the test-only entry point for
   one, **Then** it gets a fresh, fully migrated database that is removed when the test finishes, so
   tests can run in parallel against a reused Compose stack.

---

### Edge Cases

- **Postgres down or unreachable** (failure policy row "Postgres" in
  [ARCHITECTURE.md](../../ARCHITECTURE.md#failure-policy)): the reachability check and the migrate
  command fail within their time limits with "database unavailable"; producer writes fail with an
  error (callers decide how to answer, for example R1.1 returns an error to the console); the poller
  logs, backs off from 1 s doubling to a 30 s cap, and resumes by itself. The hot path is unaffected: it
  never uses this package.
- **Postgres slow** (long queries, lock waits): every claim transaction has a lock wait limit and an
  overall time limit, so a slow database delays the poller but cannot leave rows locked forever.
- **Wrong credentials**: fails like "down" but with Postgres's authentication error kept as the cause;
  no password in any message.
- **Connection address missing**: the migrate command fails at once with "missing required env var
  DATABASE_URL".
- **A handler that always fails on some batch** (a "poison" change): the poller retries it with backoff
  and logs each failure; later batches wait behind it. No dead-letter state exists in this entry (see
  Open decisions).
- **Rows committed out of id order** (transaction A takes id 10, transaction B takes id 11 and commits
  first): a poller may handle 11 before 10. Ordering is ascending among claimable rows only; consumers
  must not assume a strict global order.
- **At-least-once delivery**: a handler that succeeded but whose mark-processed step failed (connection
  lost at commit) sees the same rows again. Consumers must be idempotent.
- **An empty batch**: the handler is not called, and the poller waits one interval.
- **A migration edited after it was applied elsewhere**: not detected by this entry; committed
  migrations are append-only by rule (docs), and a fix is a new migration.
- **Two migrate runs racing with a failing migration**: the second waits for the first, then retries the
  same failed migration and fails the same way; nothing is half-applied.
- **A migration that cannot run inside a transaction** (for example building an index concurrently):
  not supported by this mechanism, because one run is one transaction; such a change needs its own
  entry and an explicit procedure.
- **Two branches each add a migration**: the one merged second may carry an older creation time; the
  order check (FR-012) fails, and the fix is to regenerate it on top of the merged history.
- **Integration tests running in parallel**: each uses its own temporary database, so one test's poller
  never claims another test's rows; temporary databases left by a killed test run carry a recognisable
  prefix and are removed by the next run's cleanup older than one hour.
- **Payloads that are not JSON** (functions, `undefined`, `Date`, `BigInt`, cycles) **or an empty
  aggregate, aggregate id or type**: appending fails before the transaction commits, with an error
  naming the field.

## Requirements *(mandatory)*

### Functional Requirements

**Reaching Postgres**

- **FR-001**: `packages/db` MUST provide one factory that opens a database handle from a connection
  address, with defaults for pool size (10), connection time limit (5 s) and idle timeout (30 s) that
  callers can override.
- **FR-002**: The handle MUST give typed query access to every table defined in `packages/db`, run
  transactions, report reachability within a time limit, and close its connections on request.
- **FR-003**: Importing any `packages/db` library module (main and `testing` exports) MUST NOT open a
  connection, read the environment or start a timer. The migrate command's entry script is the only
  module that reads the environment, when run.
- **FR-004**: Connection failures (refused, timed out, closed, authentication) MUST be recognisable by
  callers as "database unavailable" through one exported check, so later entries can map them to their
  own answer (for example an HTTP 503).
- **FR-005**: No error message, log line or thrown error from `packages/db` MUST contain the connection
  password; addresses are shown as user, host, port and database.
- **FR-006**: Postgres MUST be reached only through Drizzle over `Bun.sql`; no `pg`, `postgres.js` or other
  driver may be added to any workspace.

**Migrations**

- **FR-007**: Every Postgres table MUST be defined in one place in `packages/db`, and the committed
  migration files MUST be generated from those definitions by one repository command.
- **FR-008**: One repository command MUST apply every pending migration, in order, in one transaction,
  to the database named by `DATABASE_URL`, and report how many it applied.
- **FR-009**: Applying migrations MUST be idempotent and safe when two runs overlap: a database-level lock
  serialises runs, and each migration is recorded as applied exactly once.
- **FR-010**: A failed run MUST roll back every migration pending in that run and exit non-zero with the
  database's error, leaving migrations applied by earlier runs in place.
- **FR-011**: A unit check MUST fail when the table definitions and the committed migrations disagree,
  and its message MUST name the command that regenerates them. It MUST need no running database.
- **FR-012**: Migrations MUST be forward-only; correcting a migration means adding a new one. A unit check
  MUST fail when the committed migrations are not in strictly increasing creation order (a migration
  generated on an older branch would otherwise be skipped silently).
- **FR-013**: The migration mechanism MUST accept hand-written SQL migrations alongside generated ones
  (needed for grants and roles, for example R0.8's read-only credentials).
- **FR-014**: Apps MUST NOT apply migrations on startup; migrating is an explicit step (local setup, CI,
  deployment).

**Outbox**

- **FR-015**: `packages/db` MUST define the `outbox` table with: a generated ascending id, the aggregate
  name, the aggregate id, the change type, a JSON payload, the creation time and a processed time that
  is empty until a consumer marks the row processed. Only the processed time is a processing field.
- **FR-016**: The producer side MUST append outbox rows only inside a caller's transaction; passing a
  plain (non-transaction) handle MUST be a type error.
- **FR-017**: Appending MUST reject a payload that does not survive a JSON round trip unchanged, and an
  empty aggregate, aggregate id or type, before the transaction commits.
- **FR-018**: The consumer side MUST claim unprocessed rows with row locks that skip rows locked by
  another claimer, in ascending id order, at most a given batch size per claim, and MUST mark them
  processed in the same transaction only after the handler succeeds.
- **FR-019**: A claim transaction MUST have a lock wait limit and an overall time limit (default 30 s);
  when the handler fails, the limit passes or the connection drops, the rows MUST stay unprocessed.
- **FR-020**: `packages/db` MUST provide a poller that repeatedly claims and handles batches: it claims
  again at once after a full batch, waits a polling interval (default 1 s) after a partial or empty one,
  and after a failure waits a delay that starts at 1 s, doubles, caps at 30 s, and resets on success.
- **FR-021**: The poller MUST start only when called, MUST stop on request, and stopping MUST resolve only
  after the batch in progress has committed or rolled back.
- **FR-022**: Every poller failure MUST be logged through an injected logger with the error class and
  message, no credentials, and the current backoff.
- **FR-023**: Claimed rows MUST be delivered to the handler in the same shape the existing `OutboxRow`
  type describes (id, aggregate, aggregateId, type, payload, createdAt as an ISO 8601 string).

**Test doubles and boundaries**

- **FR-024**: `InMemoryOutbox` MUST move from the main export to a `testing` export of `packages/db`,
  implement the same consumer interface as the Postgres outbox, and drop its `MOCK(R0.3)` marker.
- **FR-025**: An outbox contract test in `packages/db` MUST be runnable against any implementation of
  the consumer interface, and MUST run against `InMemoryOutbox` in the unit run and against Postgres in
  the integration run.
- **FR-026**: A unit check MUST fail when non-test source code in `apps/*` or `packages/*` imports the
  `packages/db` `testing` export.
- **FR-027**: A unit check MUST fail when `ad-server`, `rtb-gateway` or `tracker` declares `packages/db`
  or Drizzle as a dependency (constitution I).
- **FR-028**: The `testing` export MUST provide a temporary-database helper for integration tests that
  creates a uniquely named, fully migrated database and removes it afterwards, plus a cleanup of
  temporary databases older than one hour.
- **FR-029**: The reference claim query constant and the old `Outbox` interface (append, claim,
  markDone) MUST be removed; no code imports them today.

**Documentation and bookkeeping**

- **FR-030**: `packages/db` agent notes and source header, docs/development.md (migrate step, the
  `DATABASE_URL` row) and docs/testing.md (temporary databases) MUST describe the package as it now
  exists; ARCHITECTURE.md's State and counters table MUST gain a row for the migration history;
  docs/capabilities.md MUST gain an open-risk row for Drizzle over `Bun.sql`.

### Key Entities

- **Database handle**: an open pool to one Postgres database plus typed access to its tables; created
  from a connection address; closed explicitly.
- **Table definition**: the single typed description of one Postgres table in `packages/db`, from which
  migrations are generated.
- **Migration**: one forward-only, ordered change to the schema, committed as a file; applied at most
  once per database and recorded in the database's migration history.
- **Migration history**: the record, inside each database, of which migrations were applied and when.
  Written only by the migrate command.
- **Outbox row**: one published change: aggregate, aggregate id, change type, JSON payload, created
  time, processed time. Rows are written by the producer of their row type; consumers set only the
  processed time.
- **Outbox poller**: a background loop owned by a consumer that claims, handles and marks batches.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: From an empty database, the migrate command brings the schema up to date in under 10
  seconds, and a second run applies nothing.
- **SC-002**: With 1,000 committed rows and two pollers running against the same table, every row is
  handled exactly once (counting only successful handler runs), and none is handled by both.
- **SC-003**: With a handler that fails on its first call, 100% of the rows in that batch are handled
  again on a later attempt, and none is marked processed by the failed attempt.
- **SC-004**: With a backlog of one batch and an otherwise idle database, a committed row reaches the
  handler within 2 seconds (the poller's share of the 30-second campaign-change-to-live budget).
- **SC-005**: With the database unreachable, the reachability check and the migrate command fail within
  6 seconds, and no output contains the password.
- **SC-006**: After the database comes back, a running poller handles new rows within 31 seconds without
  a restart.
- **SC-007**: The unit run passes with no running database and includes the outbox contract test, the
  schema-drift check, the migration order check, the test-double import check and the hot-path
  dependency check; changing a
  table definition without regenerating migrations makes the drift check fail.
- **SC-008**: `grep -rn "MOCK(R0.3" apps packages` returns nothing.
- **SC-009**: The success criteria above pass against the `core` Compose profile (constitution VII).

## Assumptions

- **Technology named by the entry.** This is an infrastructure entry, so the spec names what the
  roadmap entry and ADRs name: Postgres, Drizzle over `Bun.sql` (ADR 0007, ARCHITECTURE.md Stack),
  `SKIP LOCKED` (ADR 0004).
- **Connection setting.** The existing `.env.example` variable `DATABASE_URL`
  (`postgres://sirius:sirius@localhost:5432/sirius`) is kept; R0.3 is the entry that first reads it
  (docs/development.md) and keeps its name and format. Library callers pass the address in; only the
  migrate command reads the environment.
- **Outbox row shape.** The existing `OutboxRow` fields (id, aggregate, aggregateId, type, payload,
  createdAt) are kept; the only added column is the processed time, which the reference query already
  assumed (`processed_at`). Row types and payload schemas (for example "line item updated") are defined
  by their producer's entry (R1.1) in `packages/db`, not here.
- **Consumer interface replaces claim/markDone.** Row locks taken with `SKIP LOCKED` last only for their
  transaction, so separate "claim" and "mark done" calls cannot keep two pollers apart. The consumer
  interface is therefore "claim, handle and mark in one transaction" (ADR 0004: "processes the batch and
  marks it done"). No code uses the old interface today.
- **At-least-once, no strict order.** Consumers handle duplicates and do not rely on global order. This
  suits `snapshot-builder`, which rebuilds the full index (ARCHITECTURE.md flow 1).
- **Processed rows are kept.** Outbox volume is small (ADR 0004); this entry adds no purge.
- **No poller in any app yet.** R1.3 starts the poller in `snapshot-builder` and R1.1 writes rows from
  `campaign-api`; this entry only provides and tests both sides.
- **Readiness wiring is R0.5.** This entry provides the reachability check; R0.5 calls it from `/readyz`.
- **Auth tables and read-only roles are R0.8.** This entry provides the mechanism (generated and
  hand-written migrations, one schema folder) that R0.8 adds its tables and grants to.
- **Job table is R0.4.** `InMemoryJobQueue` and its `MOCK(R0.4)` marker stay where they are.
- **Test databases.** The Compose `sirius` user owns the server (it is the image's superuser), so
  integration tests may create and drop databases. Temporary databases are named with a fixed prefix.
- **No per-request code.** Nothing here runs on the hot path, and no latency budget changes. The poller's
  share of the campaign-change-to-live budget (< 30 s) is SC-004.
- **No observability spans yet.** R0.7 is not a dependency; the poller logs through an injected logger,
  and R0.7 or R1.3 adds spans.

## Open decisions for owner

| Question | Default taken | What changes if decided otherwise |
|---|---|---|
| Drizzle stable line (0.45.x ORM, 0.31.x kit) or the 1.0 release candidate? | Latest stable (`latest` dist-tag: drizzle-orm 0.45.4, drizzle-kit 0.31.11 on 2026-12-11), pinned in the root catalog | 1.0 changes the migration folder layout and some APIs; adopting it later means one upgrade task that regenerates the migration metadata, done before R0.8 if Better Auth requires it |
| Should apps apply migrations on startup? | No: an explicit `bun run db:migrate` step (local setup, CI, deploy) | Apps would call `migrate()` before reporting ready; the advisory lock already makes concurrent runs safe, but every app would need DDL rights |
| Should the outbox have a poison-row state (attempts, last error, dead)? | No: a failing batch is retried with backoff and logged; R1.3 decides if it needs more | Adds processing columns in a new migration and a dead-row alert; the contract test gains cases |
| Should processed outbox rows be purged? | No purge in R0.3; rows are kept | A retention job (R0.4 job table) deletes rows processed more than N days ago; one writer must be named for the deletion |
| Is ascending-id order among claimable rows enough, or is strict commit order required? | Best-effort id order; consumers must not rely on strict order | Strict order needs a single-consumer lock or a commit-order sequence, which lowers throughput and adds a column |
