# Research: Job table (R0.4)

Each decision: what was chosen, why, and what else was considered. Facts to confirm during
implementation are marked **verify** and each has a task in tasks.md. Everything here builds on R0.3's
contracts ([specs/003-postgres-foundation/contracts/db-package-api.md](../003-postgres-foundation/contracts/db-package-api.md)):
`createDatabase`, `Database`, `Db`, `DbTransaction`, `isDbUnavailable`, `DbUnavailableError`,
`PollerLog`, schema files in `packages/db/src/schema/*.ts` generated with `bun run db:generate`, the
`@open-sirius/db/testing` export and `createTestDatabase()`. None of them is redefined.

## R1. Claim protocol: a committed, expiring claim

- **Decision:** claiming is a short transaction that selects ready rows with
  `FOR UPDATE SKIP LOCKED`, sets them `running`, bumps `attempts`, writes a fresh `claim_token`
  (`gen_random_uuid()`), the worker name, and `visible_at = now() + visibility`, and commits. The row
  lock lasts only for that transaction; exclusivity afterwards comes from the state and the expiry.
  Complete, fail and extend are single `UPDATE … WHERE id = $1 AND claim_token = $2 AND state = 'running'
  AND visible_at > now()`; zero rows means the claim was lost.
- **Why:** ADR 0004 names attempts, backoff and a visibility timeout. Transcodes run for minutes, so the
  R0.3 outbox pattern (hold the transaction while the handler runs, bounded by
  `idle_in_transaction_session_timeout`) would pin a pooled connection per running job and cap job
  length at the claim timeout. R0.3's own Design It Twice (D1, option A) deferred the lease design to this
  entry. Design It Twice D1 below.
- **Ready condition:** `state IN ('queued','running') AND visible_at <= now() AND attempts < max_attempts`.
  A `running` row with `visible_at` in the past is an expired claim and is claimable again.
- **Expired and out of attempts:** the same claim transaction first moves `running` rows of the kind with
  `visible_at <= now() AND attempts >= max_attempts` to `dead` with
  `last_error = 'visibility timeout expired'` (also with `SKIP LOCKED`), and returns them so the worker
  loop can log them (FR-012, FR-027).
- **Clock:** every comparison uses `now()` on the server (FR-018). Durations travel as milliseconds and
  become `make_interval(secs => $n / 1000.0)`.
- **Order:** `ORDER BY visible_at, id` in the select decides which jobs are claimed (oldest ready
  first). `UPDATE … RETURNING` does not preserve that order, so the batch is returned sorted by `id`;
  callers must not depend on order within a batch.
- **Timeouts:** each queue operation runs in its own transaction with `SET LOCAL lock_timeout = '5s'` and
  `SET LOCAL statement_timeout = '5s'` (configurable, FR-019). **verify:** `SET LOCAL` inside
  `db.transaction` applies to that connection with `drizzle-orm/bun-sql` (R0.3 T005 records the same
  check for the outbox; reuse its finding).

## R2. One `visible_at` column

- **Decision:** one timestamp serves as the producer's earliest start (set at insert), the claim expiry
  (set by claim and extend) and the backoff end (set by fail). After insert it is a processing field.
- **Why:** one claim predicate and one partial index
  `jobs_ready_idx ON jobs (kind, visible_at, id) WHERE state IN ('queued','running')`. Separate
  `run_at`, `locked_until` and `retry_at` columns would need `COALESCE`/`GREATEST` in the predicate and
  defeat the index.
- **Constitution III:** the constitution lists processing fields as "status, attempts, lock and
  visibility timeout, result". `visible_at` is the visibility timeout; `claim_token` and `locked_by` are
  the lock; `last_error` is part of the result; `updated_at` and `finished_at` are bookkeeping of those
  changes. The full list is fixed in [data-model.md](data-model.md) and proposed for the ARCHITECTURE.md
  row (task T034).

## R3. Attempts, backoff and dead

- **Attempts** are counted at claim (so a crash or hang uses one). A job is claimed at most
  `max_attempts` times (default 5, range 1–100, set by the producer per job).
- **Backoff** after a failed attempt n: `d = min(cap, base · 2^(n−1))`, delay uniform in `[d/2, d]`
  ("equal jitter"), defaults base 10 s and cap 1 h. The queue computes it in JavaScript with an injected
  `random` (default `Math.random`) and passes the delay to SQL, which adds it to the server's `now()`.
  The policy is a per-call option of `fail`, so each worker sets it for its kind (FR-016).
- **Dead** when a failed attempt was the last (`attempts >= max_attempts`), when the failure is permanent,
  or when an expired claim had no attempts left. `finished_at` is set. Dead rows are never claimed.
- **Why equal jitter:** spreads retries of jobs that failed together (for example every transcode while
  MinIO was down) while guaranteeing at least half the nominal wait, which makes the contract test's
  range check meaningful.
- **Alternatives:** fixed delay (thundering herd after an outage); full jitter `[0, d]` (a retry can come
  immediately, which is what backoff is meant to prevent); backoff computed in SQL with `random()`
  (untestable without seeding the server).

## R4. Enqueue and keys

- **Decision:** `enqueueJob(executor, job)` where `executor` is `Db | DbTransaction` (type `DbExecutor`).
  Validation before the insert: kind format, key length, `maxAttempts` range, payload JSON round trip
  and size ≤ 64 KiB (UTF-8 bytes of `JSON.stringify`), `runAt` a valid `Date`. With a key:
  `INSERT … ON CONFLICT (kind, key) WHERE key IS NOT NULL DO NOTHING RETURNING id`; when nothing is
  returned, `SELECT id FROM jobs WHERE kind = $1 AND key = $2` (visible under read committed once the
  conflicting transaction has committed). Returns `{ id, created }`.
- **Why a plain handle is allowed:** flow 6 needs atomicity (creative row and transcode job in one
  transaction), so producers pass their transaction; R2.5's scheduler has no other write and may pass the
  root `db`. The outbox's "transaction only" type (R0.3 FR-016) exists because an outbox row without its
  change is meaningless; a job can stand alone.
- **Concurrency:** two producers inserting the same new key: the second waits on the first's
  uncommitted row, then does nothing (commit) or inserts (rollback). Enqueue does not set `lock_timeout`
  because it runs in the caller's transaction; the caller's own limits apply.
- **verify:** Drizzle's `onConflictDoNothing({ target: [jobs.kind, jobs.key], where: sql\`key is not null\` })`
  emits the partial-index conflict target; if not, the statement goes through `db.execute(sql\`…\`)`.

## R5. Job kinds

- **Decision:** `defineJobKind(name, schema)` returns a frozen `JobKind<P> = { name, parse(u): P }`,
  validating the name format at definition time. `schema` is any object with `parse(input: unknown): P`
  (Zod schemas satisfy it structurally), so `packages/db` gains no Zod dependency. `enqueueJob` accepts
  `kind: JobKind<P> | string`; with a `JobKind` it parses the payload first. The worker loop takes one
  `JobKind<P>` and parses each claimed payload; a parse failure fails the job as permanent.
- **Where kinds live:** constitution V puts job payloads in `packages/db`. Each producing entry adds
  `packages/db/src/jobs/kinds/<kind>.ts` (R4.1 `media.transcode`, R2.5 `billing.close_day`, R5.4
  `onboarding.backfill` and `onboarding.sync`; names are proposals for those entries). This entry
  defines none; its tests use kinds defined in test files.
- **Design It Twice** D4 below.

## R6. Worker loop

- **Decision:** `startJobWorker({ queue, kind, handler, worker, log, concurrency = 1,
  visibilityTimeoutMs = 60_000, handlerTimeoutMs = 900_000, pollIntervalMs = 1_000,
  maxClaimBackoffMs = 30_000, backoff, sleep, now })` → `{ stop(): Promise<void> }`.
  - Loop: free = concurrency − running; if free > 0, `claim({ kind, limit: free, … })`; for each job start
    a runner; if the claim returned `free` jobs and a slot is free, claim again at once, else sleep
    `pollIntervalMs` (woken early when a slot frees). Claim failure: log `warn`, sleep
    `min(max, 1_000 · 2^(failures−1))`, reset on success (same shape as R0.3's poller).
  - Runner: parse payload with the kind (failure → `fail(permanent)`); call
    `handler(payload, { job, signal })`; every `visibilityTimeoutMs / 3` call `extend`; at
    `handlerTimeoutMs` abort the signal and `fail` with `JobTimeoutError`; on resolve `complete(result)`;
    on throw `fail(err, { permanent: err instanceof PermanentJobError, backoff })`. `JobClaimLostError`
    from any of these aborts the signal, logs `warn`, and the runner ends without recording.
  - Recording an outcome that fails with `isDbUnavailable` is retried with the claim backoff until the
    claim's expiry as estimated from the loop's clock (claim time + visibility); then the runner gives up
    and logs `error` (the job will run again elsewhere).
  - `stop()`: sets stopping, aborts the poll sleep, waits for all runners (their handlers are not aborted;
    the handler time limit still applies), resolves. Idempotent.
- **Why:** FR-020–FR-027. One loop per kind keeps the handler's payload type exact; a service with two
  kinds starts two loops.
- **Injectables:** `sleep(ms, signal)` and `now()` so unit tests drive heartbeats, timeouts and backoff
  with a fake clock (docs/testing.md: pass time in explicitly).
- **Alternatives:** `every()` from `packages/obs` (fixed interval, no concurrency or backoff, and a
  dependency `db → obs`); `LISTEN/NOTIFY` wake-ups (sub-second pickup is not needed; a 1 s poll meets
  SC-002; can be added behind the same loop later).

## R7. Test double, contract test and fixtures

- **Decision:** `@open-sirius/db/testing` gains `InMemoryJobQueue` (implements `JobQueue`, plus
  `enqueue(job)` with the same validation as `enqueueJob` through a shared pure `validateNewJob`, a
  constructor taking `{ now, random }`), `jobQueueContract(name, make)` registering `bun:test` cases, and
  the fixture type `JobQueueFixture { queue, enqueue, advance(ms), inspect(id), cleanup }`.
  - In memory, `advance` moves the injected clock.
  - In Postgres, `advance(ms)` shifts every `visible_at` in the test database back by `ms`
    (`UPDATE jobs SET visible_at = visible_at - make_interval(…)`), which is equivalent to time passing
    for every predicate (all compare `visible_at` with `now()`). It is test-only code in the testing
    export and runs only on a temporary database.
  - `inspect(id)` returns `{ state, attempts, maxAttempts, lastError, result, visibleInMs, finished }`,
    with `visibleInMs` computed on the server for Postgres.
- **Contract cases:** enqueue validation per field; key dedupe returns the same id with
  `created: false` in every state; `runAt` in the future hides the job until `advance`; claim respects
  kind, limit, readiness and order; claim bumps attempts and hides the job for the visibility timeout;
  concurrent claims are disjoint (in memory: claim from inside a pending claim); complete with result;
  extend moves the expiry; expired claim is reclaimable and the stale token gets `JobClaimLostError` on
  complete, fail and extend; fail queues with `visibleInMs` in the backoff range; last attempt fails to
  dead; permanent fails to dead; expired claim with no attempts left goes dead on the next claim with the
  fixed last error and is reported in `died`; dead and done are never claimed; result and payload round
  trip; long error truncated to 2,048 characters.
- **Why:** constitution VII and docs/testing.md; the same contract keeps the double honest (R0.3 R7
  pattern).

## R8. Enforcement

- R0.3's `boundaries.test.ts` already fails on production imports of `@open-sirius/db/testing` and on
  hot-path apps depending on `packages/db`; nothing to add.
- New unit checks in `packages/db/src/jobs/jobs.schema.test.ts`: the table's check constraints exist in
  the generated migration (state values, kind format, key length, max attempts range, running ⇔ claim
  token, finished ⇔ done/dead); kind regex in TypeScript equals the one in the check constraint (one
  constant used by both).
- Type-level: `JobKind<P>` makes `enqueueJob(tx, { kind: k, payload })` reject a payload not assignable to
  `P` (`@ts-expect-error` line in a types test).
- **Gap (proposed, not in this entry):** "each job kind has one producer app" is enforced only by
  documentation (ARCHITECTURE.md row and the kind's TSDoc). A later check could map kinds to the app
  allowed to call `enqueueJob` with them.

## R9. Failure behavior of new dependencies (Principle VI)

The only dependency is Postgres, already introduced by R0.3; this entry adds new ways of using it.

| Dependency, caller | Slow | Down | Where tested |
|---|---|---|---|
| Postgres, producers (`enqueueJob`) | Waits within the caller's transaction and limits; a concurrent enqueue of the same key waits for the other transaction | Throws a Bun.sql error that `isDbUnavailable` recognises; caller's transaction rolls back; caller answers (failure-policy row "Postgres") | `jobs.integration.test.ts` closed-port case |
| Postgres, queue operations (claim, extend, complete, fail) | Bounded by `lock_timeout` 5 s and `statement_timeout` 5 s | Throw; nothing changes in the table | `jobs.integration.test.ts` |
| Postgres, worker loop | Claims slow down; heartbeats every visibility/3 leave two chances before expiry | Claims back off 1 s → 30 s and resume by themselves; outcome writes retried until claim expiry, then the job runs again elsewhere (at-least-once); the hot path is unaffected | `worker.test.ts` (scripted queue), `jobs.integration.test.ts` (`ALLOW_CONNECTIONS false`) |

Nothing is called per request on the hot path, so no circuit breaker is needed (constitution VI applies
to per-request dependencies). The existing failure-policy row "Postgres" covers the behavior; no new row.

## R10. Latency budget (Principle I)

No per-request code changes and no change to the direct-sold, RTB, beacon or SSAI budgets. Hot-path apps
never import `packages/db` (R0.3 check). Control-plane expectations: enqueue adds one insert (two
statements with a key) to the caller's transaction; an idle worker loop picks a job up within one polling
interval plus one claim (SC-002: < 2 s).

## Design It Twice

Contracts whose home is `packages/db` (constitution V: "Postgres tables, outbox and job payloads"). Each
pass started from the requirement, not from the previous design.

### D1. Claim protocol (table semantics)

Requirement: a job runs for seconds to minutes; two workers never hold it at once; a crash, hang or lost
connection frees it after a bounded time; a stale worker cannot overwrite a newer attempt; retries back
off; poison jobs stop. Hide: locking, expiry arithmetic, attempt counting.

| Design | Surface | Hidden behavior | Error semantics | Testability | Trade-off |
|---|---|---|---|---|---|
| A. Hold a transaction per job (`FOR UPDATE SKIP LOCKED`, handler inside, R0.3 outbox style) | `drain(handler)` | Everything | Crash releases at once; handler length capped by the session timeout | Simple in memory | One pooled connection per running job; minutes-long transactions bloat Postgres (vacuum, locks); no heartbeat possible |
| B. Committed claim with expiry and token (`visible_at`, `claim_token`) | claim / extend / complete / fail | Lock, expiry, attempts, token check | Stale worker gets "claim lost"; crash frees after the timeout | In memory with an injected clock; Postgres via `advance` | Recovery waits a visibility timeout; we own ~4 statements |
| C. Session advisory locks per job (`pg_try_advisory_lock(id)` on a reserved connection) | claim / release | Lock lifetime = connection | Crash releases at once; a pooled connection per running job | Hard in memory; advisory locks are per session | Same connection cost as A, plus lock bookkeeping outside the table; invisible to SQL inspection of the table |

**Choice: B.** It is the design ADR 0004 names (visibility timeout), costs no connection while a handler
runs, and leaves the full state inspectable with SQL. A and C both pin a connection per running job, which
with `media-worker` concurrency and a pool of 10 is a hard limit, and A caps handler time.

### D2. Producer API

Requirement: a job is saved if and only if the producer's change is saved when they share a transaction;
standalone scheduling is possible; duplicates of a logical job collapse. Hide: table, columns, conflict
handling.

| Design | Surface | Error semantics | Trade-off |
|---|---|---|---|
| A. `enqueueJob(executor: Db \| DbTransaction, job) → { id, created }` | 1 function | Validation throws before insert; DB errors propagate to the caller's transaction | Caller chooses atomicity; mirrors R0.3's `appendOutbox` |
| B. `JobQueue.enqueue(job)` on the queue object (today's interface) | 1 method | Same | Cannot join the producer's transaction without an ambient transaction; the queue object would need the producer's connection |
| C. `kind.enqueue(tx, payload, opts)` methods on each `JobKind` | 1 method per kind | Same | Ties the kind descriptor to Postgres, so the in-memory double needs a second path; kind objects stop being plain data |

**Choice: A.** B cannot express "same transaction"; C couples the payload definition (pure) to storage.
The in-memory double keeps an `enqueue(job)` method with the same validation, test-only.

### D3. Worker-side interface and loop

Requirement: the three consuming entries run handlers safely (concurrency, heartbeats, timeouts, backoff,
stop) without re-implementing it, and unit tests run without a database.

| Design | Surface | Hidden behavior | Testability | Trade-off |
|---|---|---|---|---|
| A. Low-level `JobQueue` (claim, extend, complete, fail) plus `startJobWorker` built only on that interface | 4 methods + 1 function | Heartbeats, timeouts, backoff, settlement retries in the loop; SQL in the queue | Loop tested with a scripted `JobQueue`; queue tested by the contract | Two layers, but each is small and the seam has two real implementations (Postgres, in-memory) |
| B. Only `startJobWorker(database, …)`; no public queue interface | 1 function | Everything | Loop tests need Postgres or a second private seam | Smallest surface; the in-memory double has nothing to implement, so constitution VII's move has no target |
| C. Pull iterator: `for await (const job of jobs(kind)) { … job.complete() }` | 1 generator + methods on job | Claiming; caller does heartbeats and timeouts | Easy to fake | Every consumer re-implements heartbeat and timeout, which is the duplication this entry removes |

**Choice: A.** The `JobQueue` seam is justified by two implementations used today (Postgres and the
`testing` double run through one contract test); the loop gives depth on top of it. B loses the double's
interface; C pushes the hard parts back to every consumer.

### D4. Job kind definition

Requirement: a producer and a worker of a kind agree on one payload shape that lives in `packages/db`
(constitution V), checked at enqueue and at claim, without a new dependency.

| Design | Surface | Trade-off |
|---|---|---|
| A. `defineJobKind(name, { parse })` → `JobKind<P>` (structural; Zod schemas fit) | 1 function, 1 type | Typed enqueue and handler; no Zod dependency in `packages/db` |
| B. Plain string kinds, payload `unknown`, each side validates | none | Nothing enforces that both sides use the same shape; drift shows up as dead jobs in production |
| C. Payload schemas in `packages/schema` with a kind registry there | registry + import | `packages/schema` owns event payloads, not job payloads (constitution V table); splits the job contract across two homes |

**Choice: A.** B gives no contract; C contradicts the home table.

## Build-right closeout

```text
Principles applied: requirements fit (R0.4 scope only; kinds, app wiring, metrics, requeue and purge left
  to R2.5, R4.1, R5.4, R0.7 and the owner), dependency direction (db → config only, unchanged from R0.3;
  hot path never → db, checked by R0.3), small public surface (enqueueJob, defineJobKind, JobQueue with 4
  methods, postgresJobQueue, startJobWorker, 3 error classes), side effects (no I/O on import; loop starts
  only when called), failure semantics (claim lost, permanent, timeout and DB-unavailable are distinct and
  routable), security (no payloads or credentials in logs; last error truncated), enforcement (contract
  test on both implementations, check constraints, types test).
Required changes: none.
Enforcement gap: one producer per job kind is documentation only (R8); proposed as a later check.
Residual risk: a handler outliving its claim can overlap with a retry (at-least-once; handlers must be
  idempotent and tolerate overlap); Drizzle partial-index conflict targets over Bun.sql (verify task).
```
