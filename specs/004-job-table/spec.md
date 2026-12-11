# Feature Specification: Job table

**Feature Branch**: `004-job-table`

**Created**: 2026-12-11

**Status**: Draft

**Input**: User description: "R0.4: Job table. Durable background work with retries. In: job table in `packages/db` with attempts, backoff, visibility timeout and a dead state ([ADR 0004](docs/adr/0004-postgres-outbox-and-job-table.md)), `InMemoryJobQueue` moved to the `testing` export; used later by R2.5, R4.1 and R5.4"

## Context

Three control-plane services need background work that survives restarts and retries on failure
([ADR 0004](../../docs/adr/0004-postgres-outbox-and-job-table.md)): `campaign-api` produces transcode
jobs that `media-worker` runs (R4.1, [flow 6](../../ARCHITECTURE.md#6-creative-upload-and-renditions)),
`billing` produces and runs the daily close per account (R2.5), and `onboarding` produces and runs
backfill and sync jobs (R5.4). The ARCHITECTURE.md
[State and counters](../../ARCHITECTURE.md#state-and-counters) row "Job table" already names the
producer of each job kind and says workers update only processing fields.

Today `packages/db` has only a `JobQueue` interface and an `InMemoryJobQueue` test double in its main
export (`MOCK(R0.4)`). Nothing in production uses either. R0.3
([specs/003-postgres-foundation](../003-postgres-foundation/)) provides the database handle, the
migrations mechanism, the `testing` export and the temporary-database helper this entry builds on.

This entry delivers a library in `packages/db`; it changes no app behavior. The people served are
the contributors who build R2.5, R4.1 and R5.4, and the operators who look at stuck or failed work.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Enqueue work durably with the change that causes it (Priority: P1)

A producer (from R4.1, `campaign-api` after a creative upload) records a job in the same transaction
as the change that needs it, so either both are saved or neither is. A producer that schedules
recurring work (from R2.5, `billing` scheduling one close per account and day) can enqueue the same
logical job many times, from several instances, and only one job exists. A producer can ask for a job
to run no earlier than a given time.

**Why this priority**: Without durable, atomic enqueueing, a creative can be saved with no transcode
job, or a day can be closed twice. Every later use starts here.

**Independent Test**: In a fresh database, enqueue a job in a committed transaction and another in a
rolled-back one; see only the first claimable. Enqueue the same kind and key twice; see one job and
the same id returned both times. Enqueue with a start time one minute ahead; see it not claimable now.

**Acceptance Scenarios**:

1. **Given** a producer enqueues a job inside a transaction that also writes other data, **When** the
   transaction commits, **Then** the job is claimable by workers of its kind; **When** it rolls back
   instead, **Then** no job exists.
2. **Given** a job of a kind with a given key exists in any state, **When** a producer enqueues the same
   kind and key again, **Then** no second job is created and the producer learns the existing job's id
   and that it was not newly created.
3. **Given** a producer enqueues a job with a start time in the future, **When** a worker claims before
   that time, **Then** the job is not handed out; **When** the time has passed, **Then** it is.
4. **Given** a payload that is not plain JSON, larger than the payload limit, an invalid kind name, an
   empty or over-long key, or a maximum-attempts value out of range, **When** a producer enqueues it,
   **Then** enqueueing fails with an error naming the field, before anything is written.
5. **Given** Postgres is down, **When** a producer enqueues, **Then** it fails with the shared
   "database unavailable" error and nothing is written.

---

### User Story 2 - Workers claim jobs exclusively, under a visibility timeout (Priority: P1)

A worker (from R4.1, `media-worker`) claims a batch of ready jobs of the kinds it handles. While it
holds a job no other worker gets it. The claim lasts for a visibility timeout; the worker can extend
it while the work is still running. If the worker crashes, hangs past its timeout or loses its
connection, the job becomes claimable again after the timeout, and the stale worker can no longer
record an outcome for it.

**Why this priority**: Transcodes and closes take seconds to minutes, so a job cannot be held by an
open transaction the way an outbox batch is (R0.3); a timed claim is the mechanism ADR 0004 names.

**Independent Test**: Enqueue 1,000 jobs; run four workers; see every job completed exactly once and
none held by two workers at once. Claim a job and let its timeout pass without extending; see another
worker claim it and the first worker's completion rejected.

**Acceptance Scenarios**:

1. **Given** ready jobs of several kinds, **When** a worker claims up to N jobs of the kinds it names,
   **Then** it receives at most N jobs, only of those kinds, oldest ready first, each marked as running,
   with its attempt count increased by one and a claim that expires after the visibility timeout.
2. **Given** two workers claim at the same time, **When** both receive jobs, **Then** no job is held by
   both.
3. **Given** a worker holds a job, **When** it completes it with an optional result before its claim
   expires, **Then** the job is done, keeps the result, and is never handed out again.
4. **Given** a worker holds a job, **When** it extends the claim before it expires, **Then** the job stays
   hidden from other workers until the new expiry.
5. **Given** a worker's claim expired and the job has attempts left, **When** another worker claims,
   **Then** the job is handed out again with its attempt count increased; **When** the first worker
   then tries to complete, fail or extend it, **Then** it is told the claim was lost and nothing changes.
6. **Given** a worker's claim expired and the job has used all its attempts, **When** any worker next
   claims, **Then** the job moves to the dead state with a last error saying its visibility timeout
   expired, and is not handed out.

---

### User Story 3 - Failures retry with backoff and end in a dead state (Priority: P1)

When a job fails, the worker reports the error. The job waits a growing, jittered delay and runs again,
until it has used its maximum attempts; then it is dead, with its last error kept for an operator. A
worker can declare a failure permanent (for example a payload that no longer parses), which makes the
job dead at once.

**Why this priority**: "Durable background work with retries" is the entry's intent; a poison job must
stop retrying and stay visible.

**Independent Test**: Enqueue a job with three attempts; fail it three times; see it wait longer each
time and end dead with the third error. Fail another permanently; see it dead after one attempt.

**Acceptance Scenarios**:

1. **Given** a running job with attempts left, **When** its worker fails it with an error, **Then** the job
   is queued again, not claimable until its backoff delay has passed, and keeps the error as its last
   error.
2. **Given** consecutive failures of one job, **When** the delays are compared, **Then** each delay is
   drawn from a range that doubles with every attempt, up to a cap.
3. **Given** a running job on its last attempt, **When** its worker fails it, **Then** the job is dead and
   keeps the error.
4. **Given** a running job with attempts left, **When** its worker fails it as permanent, **Then** the job
   is dead at once.
5. **Given** a dead job, **When** any worker claims, **Then** it is never handed out again; **When** an
   operator inspects the job table, **Then** they see its kind, key, payload, attempts, last error and
   when it died.
6. **Given** an error message longer than the last-error limit, **When** it is recorded, **Then** it is
   truncated to the limit, not rejected.

---

### User Story 4 - A worker loop that runs handlers safely (Priority: P2)

A service that runs jobs (from R2.5, R4.1, R5.4) starts one worker loop with its kinds, a handler and a
concurrency limit. The loop claims only as many jobs as it has free slots, keeps each claim alive while
its handler runs, completes or fails the job from the handler's outcome, gives up on a handler that runs
past its time limit, waits with a growing delay while Postgres is down and resumes on its own, and on
stop finishes the handlers in progress before resolving.

**Why this priority**: Without a shared loop, each of the three consuming entries would re-implement
claiming, heartbeats, timeouts and backoff, and get them wrong differently. It is P2 because the queue
operations (Stories 2 and 3) are usable on their own.

**Independent Test**: With a fake clock and a scripted queue, start a loop with concurrency 2 and see at
most 2 handlers at once, claims extended while a slow handler runs, a timed-out handler's job failed and
its signal aborted, backoff of 1, 2, 4 … 30 s while claims fail, and stop resolving only after
in-progress handlers finish.

**Acceptance Scenarios**:

1. **Given** a loop with concurrency C and a backlog, **When** it runs, **Then** at most C handlers run at
   once and it claims again as soon as a slot frees.
2. **Given** a handler resolves (optionally with a result), **When** the loop records it, **Then** the job is
   done; **Given** it throws, **Then** the job is failed (permanent if the error is marked permanent).
3. **Given** a handler runs longer than a third of the visibility timeout, **When** the loop runs, **Then**
   it extends the claim before it expires, for as long as the handler runs and the time limit allows.
4. **Given** a handler runs past the handler time limit, **When** the limit passes, **Then** its abort
   signal fires, the job is failed with a timeout error, and a later outcome from that handler is
   ignored.
5. **Given** another worker took over a job (claim lost), **When** the loop learns of it on extend,
   complete or fail, **Then** it aborts that handler's signal, logs a warning and records nothing.
6. **Given** Postgres goes down while the loop runs, **When** it comes back, **Then** the loop resumes
   without a restart, having waited 1 s doubling to a 30 s cap between claim attempts.
7. **Given** a running loop, **When** it is stopped, **Then** no new job is claimed and stopping resolves
   after every in-progress handler has finished and its outcome was recorded (or its claim was lost).
8. **Given** no job is ready, **When** the loop is idle, **Then** a newly enqueued job is picked up within
   one polling interval (1 s by default).

---

### User Story 5 - Test double out of production code, proven equal (Priority: P2)

A contributor writing unit tests for a producer or worker uses an in-memory job queue from the
database package's test-only entry point, with a controllable clock. It behaves like the Postgres job
table on every rule the shared job-queue contract test checks, because the same contract test runs
against both.

**Why this priority**: Constitution VII requires the move; it is P2 because nothing in production
imports the double today.

**Independent Test**: Run the unit tests and see the contract test pass against the in-memory queue; run
the integration tests and see it pass against Postgres; list the main entry point's exports and see no
in-memory queue.

**Acceptance Scenarios**:

1. **Given** the package's main entry point, **When** its exports are listed, **Then** the in-memory job
   queue is not among them, and it is available from the test-only entry point with no mock marker.
2. **Given** the shared job-queue contract test, **When** it runs against the in-memory queue (unit run)
   and against Postgres (integration run), **Then** both pass.
3. **Given** the in-memory queue, **When** a test advances its clock past a claim's expiry or a backoff
   delay, **Then** it behaves as the Postgres table does when that time has passed.

---

### Edge Cases

- **Postgres down or unreachable** (failure-policy row "Postgres" in
  [ARCHITECTURE.md](../../ARCHITECTURE.md#failure-policy)): enqueue fails with "database unavailable"
  and the caller's transaction rolls back (the caller answers, for example R4.1 returns an error to the
  console); claims fail and the worker loop backs off 1 s → 30 s and resumes by itself; a complete or
  fail that cannot be recorded is retried with that backoff until the claim expires, after which the
  job runs again elsewhere (at-least-once). The hot path is unaffected: it never uses this package.
- **Postgres slow**: claims, extends and outcome writes have a lock-wait limit (5 s) and a statement time
  limit (5 s), so a slow database delays work but cannot leave a job locked forever.
- **A worker crashes mid-job**: the job is claimable again once its visibility timeout passes; that
  attempt counts.
- **A worker's clock is wrong**: all times (ready, claim expiry, backoff) are compared on the database
  server's clock, never the worker's.
- **A handler succeeds but completion fails** (connection lost at commit): the job may run again; handlers
  must be idempotent. This is the same at-least-once rule as the outbox.
- **The claim expires while the handler is still running** (missed heartbeats, long pause): a second
  worker may run the job at the same time as the first; the first can no longer record an outcome.
  Handlers must tolerate an overlapping duplicate run (for example, write renditions to deterministic
  paths).
- **A kind nobody handles**: its jobs stay queued; nothing fails. (A queued-age alert is later work.)
- **Two jobs about the same thing without a key** (for example two uploads of one creative): both run,
  possibly at once; producers that need one-at-a-time use a key.
- **A payload that a worker can no longer parse** (its kind's schema changed): the worker fails the job
  as permanent; it is dead after one attempt.
- **Enqueueing with a key whose earlier job is dead**: no new job is created (keys are unique per kind for
  ever); the producer sees the dead job's id. To run it again it uses a new key (see Open decisions).
- **Clock-free unit tests**: the in-memory queue and the worker loop take an injected clock and sleep.
- **Many dead or done jobs accumulate**: rows are kept; the claim stays fast because it reads only queued
  and running jobs through a partial index.
- **Integration tests running in parallel**: each uses its own temporary database (R0.3), so one test's
  worker never claims another test's jobs.

## Requirements *(mandatory)*

### Functional Requirements

**Job table**

- **FR-001**: `packages/db` MUST define a job table with, per job: a generated ascending id, the kind, an
  optional key, a JSON payload, a state (`queued`, `running`, `done`, `dead`), the attempt count, the
  maximum attempts, the time from which the job is visible to claims, the current claim's token and
  worker name, the last error, an optional JSON result, and the created, updated and finished times.
- **FR-002**: The table MUST be created by a migration generated from its definition with R0.3's
  mechanism; the R0.3 drift and order checks MUST pass with it.
- **FR-003**: The kind and key together MUST be unique when a key is given, across every state.
- **FR-004**: Producers MUST set only the creation fields (kind, key, payload, maximum attempts and the
  initial visible-from time). Workers MUST change only processing fields: state, attempts, visible-from
  time, claim token, worker name, last error, result, updated and finished times (constitution III).

**Producer side**

- **FR-005**: `packages/db` MUST provide an enqueue operation that inserts one job using the caller's
  transaction or database handle, so a job can be saved atomically with the change that causes it.
- **FR-006**: Enqueue MUST accept a kind (lowercase dotted name, 1–64 characters), a payload, an optional
  key (1–200 characters), an optional earliest start time and an optional maximum attempts (1–100,
  default 5).
- **FR-007**: Enqueue MUST reject, before writing, a payload that does not survive a JSON round trip
  unchanged or whose JSON is larger than 64 KiB, and any field outside its allowed range, with an error
  naming the field.
- **FR-008**: Enqueue with an existing kind and key MUST write nothing and return the existing job's id
  with an indication that it was not created; otherwise it returns the new id and that it was created.
- **FR-009**: `packages/db` MUST provide a way to describe a job kind once (its name and how to validate
  its payload) so a producer and a worker of that kind share one definition; enqueueing through a kind
  description MUST validate the payload with it. Kinds themselves are defined by the entries that
  produce them (R2.5, R4.1, R5.4), in `packages/db`.

**Worker side**

- **FR-010**: Claim MUST hand out at most a given number of jobs of the given kinds that are `queued` or
  `running` with an expired claim, whose visible-from time has passed and whose attempts are below their
  maximum, skipping jobs another claimer is locking, oldest visible-from first (then id).
- **FR-011**: Claiming a job MUST, in one transaction: set it `running`, increase its attempts by one, give
  it a new claim token and the worker's name, and set its visible-from time to now plus the visibility
  timeout (default 60 s, allowed 1 s–1 h).
- **FR-012**: In the same transaction, claim MUST move to `dead` any `running` job of the given kinds whose
  claim expired and whose attempts have reached their maximum, recording "visibility timeout expired"
  as its last error.
- **FR-013**: Complete, fail and extend MUST take the claim token, MUST act only if the job is `running`
  with that token and an unexpired claim, and otherwise MUST report "claim lost" and change nothing.
- **FR-014**: Complete MUST set the job `done` with an optional result (JSON round trip, at most 64 KiB)
  and its finished time.
- **FR-015**: Fail MUST record the error message (truncated to 2,048 characters) as the last error, and
  then either set the job `dead` with its finished time (attempts reached their maximum, or the failure
  is marked permanent) or `queued` with its visible-from time moved to now plus the backoff delay.
- **FR-016**: The backoff delay after attempt n MUST be drawn uniformly between half and all of
  `min(cap, base × 2^(n−1))`, with defaults base 10 s and cap 1 h, set by the worker, and the random
  source injectable for tests.
- **FR-017**: Extend MUST move the claim's expiry to now plus a given visibility timeout.
- **FR-018**: Every time comparison (visible-from, claim expiry, backoff) MUST use the database server's
  clock in the Postgres implementation, and an injected clock in the in-memory one.
- **FR-019**: Every claim, extend, complete and fail MUST run with a lock-wait limit and a statement time
  limit (5 s each by default).

**Worker loop**

- **FR-020**: `packages/db` MUST provide a worker loop that takes a queue, kinds, a handler, a worker name
  and a logger, with concurrency (default 1), visibility timeout (default 60 s), handler time limit
  (default 15 min), polling interval (default 1 s) and backoff settings, and starts only when called.
- **FR-021**: The loop MUST claim only as many jobs as it has free slots, claim again at once when it got
  a full batch and a slot is free, and otherwise wait the polling interval.
- **FR-022**: The loop MUST give each handler the job and an abort signal; it MUST extend each claim every
  third of the visibility timeout while the handler runs; it MUST complete the job when the handler
  resolves and fail it when the handler throws, as permanent when the error is marked permanent.
- **FR-023**: When a handler passes its time limit, the loop MUST abort its signal, fail the job with a
  timeout error and ignore that handler's later outcome.
- **FR-024**: When extend, complete or fail reports "claim lost", the loop MUST abort that handler's signal
  (if still running), log a warning and record nothing.
- **FR-025**: When a claim fails, the loop MUST log the error class and message (no credentials) and wait
  1 s, doubling up to 30 s, resetting after a successful claim. A complete or fail that cannot be
  recorded MUST be retried with the same backoff until the claim expires.
- **FR-026**: Stop MUST prevent new claims and resolve only after every in-progress handler has finished
  and its outcome was recorded, abandoned on claim expiry, or reported lost.
- **FR-027**: The loop MUST log, through the injected logger and without payloads or credentials: each
  job that goes dead (id, kind, attempts, last error), each lost claim, each handler timeout, each claim
  failure with its backoff, and recovery after failures.

**Test double and boundaries**

- **FR-028**: `InMemoryJobQueue` MUST move from the main export to the `testing` export of `packages/db`,
  implement the same worker-side interface as the Postgres queue plus an enqueue with the same rules,
  take an injectable clock and random source, and drop its `MOCK(R0.4)` marker.
- **FR-029**: A job-queue contract test in `packages/db` MUST be runnable against any implementation of
  the worker-side interface, and MUST run against `InMemoryJobQueue` in the unit run and against Postgres
  in the integration run.
- **FR-030**: The old `JobQueue` interface (enqueue, claim by one kind, complete and fail by id) and the
  old `Job` shape MUST be replaced; no code imports them today. The existing `JobState` values are kept.

**Documentation and bookkeeping**

- **FR-031**: `packages/db` agent notes and source header, docs/testing.md (where the job-queue double
  lives) and the ARCHITECTURE.md "Job table" State and counters row (processing fields listed as in
  FR-004) MUST describe the job table as it now exists; docs/capabilities.md MUST state the job table's
  capacity limit from ADR 0004.

### Key Entities

- **Job**: one unit of background work: kind, optional key, JSON payload, state, attempts and maximum
  attempts, visible-from time, current claim (token, worker, expiry), last error, optional result,
  created, updated and finished times. Created by its kind's producer; processed by workers of its
  kind.
- **Job kind**: a named type of job with one producer app and one payload shape, defined in
  `packages/db` by the entry that produces it (R4.1: transcode; R2.5: daily close; R5.4: backfill and
  sync).
- **Claim**: a worker's exclusive, time-limited hold on a running job, identified by a token; it can be
  extended, and ends with complete, fail, expiry or loss.
- **Worker loop**: a background loop owned by a consuming service that claims jobs, runs a handler for
  each and records the outcome.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: With 1,000 committed jobs and four workers claiming concurrently, every job is completed
  exactly once, none is held by two workers at once, and no handler runs twice for a job whose claim
  never expired.
- **SC-002**: A job enqueued in a rolled-back transaction is never claimable; one enqueued in a committed
  transaction is picked up by an idle worker loop within 2 seconds.
- **SC-003**: A job whose worker stops responding becomes claimable again no later than 1 second after
  its visibility timeout, and the stale worker's later outcome changes nothing.
- **SC-004**: A job that always fails, with maximum attempts 3, ends dead after exactly 3 attempts, each
  wait within its backoff range, with the third error kept; a permanently failed job is dead after 1.
- **SC-005**: Enqueueing the same kind and key 10 times from 4 concurrent producers creates exactly one
  job.
- **SC-006**: After the database comes back, a running worker loop claims new jobs within 31 seconds
  without a restart.
- **SC-007**: The unit run passes with no running database and includes the job-queue contract test
  against the in-memory queue and the worker-loop tests; the integration run passes the same contract
  test against Postgres.
- **SC-008**: `grep -rn "MOCK(R0.4" apps packages` returns nothing.
- **SC-009**: The success criteria above pass against the `core` Compose profile (constitution VII).

## Assumptions

- **Technology named by the entry.** This is an infrastructure entry: it names Postgres, `SKIP LOCKED`
  (ADR 0004) and the R0.3 stack (Drizzle over `Bun.sql`, `createDatabase`, `Db`/`DbTransaction`,
  migrations from `src/schema/*.ts` with `drizzle-kit generate`, `isDbUnavailable`, the `/testing`
  export and `createTestDatabase`). Nothing here redefines an R0.3 contract.
- **Timed claim, not an open transaction.** R0.3's outbox holds a transaction while its handler runs;
  jobs run for minutes (transcodes), so a claim is a committed state change with an expiry (ADR 0004's
  visibility timeout). R0.3's research (Design It Twice D1) left this "lease" design to R0.4.
- **One visible-from column for start time, claim expiry and backoff.** The producer sets it once at
  insert (earliest start); afterwards it is a processing field: claim sets it to the claim expiry, fail
  sets it to the backoff end. This keeps one claim condition and one index.
- **Attempts count claims.** An attempt is used when a job is claimed, so a crash or hang uses one; a
  job is never claimed more than its maximum attempts.
- **Defaults.** Maximum attempts 5 (today's `InMemoryJobQueue`); visibility timeout 60 s with an extend
  every 20 s; handler time limit 15 min; backoff base 10 s, doubling, cap 1 h, with jitter; idle
  polling 1 s; claim-failure backoff 1 s → 30 s (as R0.3's poller). Each consuming entry may override
  them for its kind.
- **Payloads stay small.** Payloads and results are at most 64 KiB of JSON; large inputs and outputs
  (audio, logs) live in MinIO and the payload names them.
- **Keys are unique per kind for ever.** This makes "one close per account and day" (R2.5) safe to
  enqueue from every `billing` instance.
- **At-least-once.** A job may run more than once (lost completion, expired claim); handlers are
  idempotent. This matches flow 6 and R0.3's outbox.
- **No priorities, cancellation, per-key serialisation, cron scheduling or dependencies between jobs.**
  M1–M4 jobs are simple retries (ADR 0004). R2.5 schedules its closes itself, using keys.
- **Done and dead jobs are kept.** Volume is small (ADR 0004: hundreds of jobs per second at most); this
  entry adds no purge.
- **No app wiring.** R4.1 wires `campaign-api` and `media-worker`, R2.5 `billing`, R5.4 `onboarding`, each
  defining its job kinds in `packages/db`. Their existing `MOCK(R4.1)` and other markers stay.
- **No metrics or spans yet.** R0.7 is not a dependency; the worker loop logs through an injected logger.
  Dead-job and queue-age alerts come with the consuming entries or R0.7's patterns.
- **No per-request code.** Nothing here runs on the hot path; no latency budget changes. The hot path
  never imports `packages/db` (R0.3's boundary check).
- **Logger shape.** The worker loop takes R0.3's structural `PollerLog` (`info`, `warn`, `error`), which
  `packages/obs`'s logger satisfies; `packages/db` gains no dependency on `packages/obs`.

## Open decisions for owner

| Question | Default taken | What changes if decided otherwise |
|---|---|---|
| Should there be a way to re-run a dead job? | No operation in R0.4; the producer enqueues a new job (with a new key if it uses keys). Dead jobs stay for inspection | A `requeueDead(id)` operation (resets state, attempts and visible-from) and a named operator role or tool as its writer; one contract test case |
| Should done and dead jobs be purged? | No purge; rows are kept | A retention job (itself a job kind) deletes done jobs after N days and dead jobs after M days; its producer must be named in the State table |
| Is a key unique for ever, or only while a job with it is queued or running? | For ever, across every state | "While active" lets a producer re-enqueue after a job is done or dead with the same key, but a late duplicate enqueue could then re-run a finished daily close; the unique index becomes partial |
| Default retry policy (5 attempts, 10 s base doubling to 1 h) | As stated; each consuming entry may override per kind | Only defaults change; consuming entries that rely on the defaults (none yet) would retry more or less often |
| Should jobs have priorities? | No; oldest ready first | A priority column in the claim order and the index; producers choose a priority |
