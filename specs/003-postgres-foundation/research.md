# Research: Postgres foundation (R0.3)

Each decision: what was chosen, why, and what else was considered. Facts checked while writing this
plan are marked **verified** (with how); facts to confirm during implementation are marked **verify**
and each has a task in tasks.md.

## R1. Drizzle version and driver

- **Decision:** `drizzle-orm` 0.45.x and `drizzle-kit` 0.31.x (the npm `latest` dist-tags on
  2026-12-11: 0.45.4 and 0.31.11), both in the root catalog because the pair must move together and
  R0.8 (`packages/auth`, Better Auth's Drizzle adapter) also imports `drizzle-orm`. Driver:
  `drizzle-orm/bun-sql` over `Bun.sql`; migrations through `drizzle-orm/bun-sql/migrator`.
- **Why:** ADR 0007 and ARCHITECTURE.md Stack name Drizzle over `Bun.sql`. **Verified** (npm registry
  metadata of drizzle-orm 0.45.4): the package exports `./bun-sql`, `./bun-sql/driver`,
  `./bun-sql/session` and `./bun-sql/migrator`, with `bun-types` as an optional peer. 1.0 is still
  `rc` (1.0.0-rc.6) and changes the migration folder layout.
- **Alternatives:** Drizzle 1.0 RC (owner decision in spec.md; rejected as default because an RC
  can still change the migration format we commit); raw `Bun.sql` without Drizzle (contradicts ADR
  0007 and R0.8's Drizzle adapter).
- **Fallback inside the stack:** if a specific statement misbehaves through `drizzle-orm/bun-sql`
  (**verify** with the spike task: transactions, `jsonb` round trip, `FOR UPDATE SKIP LOCKED`,
  `timestamptz` to ISO string), that one statement runs through Drizzle's `sql` template via
  `db.execute`, or as a last resort through the same `Bun.sql` client the handle wraps. Tables are
  still defined in Drizzle. The workaround is recorded in docs/capabilities.md.

## R2. Database handle

- **Decision:** `createDatabase({ url, maxConnections = 10, connectTimeoutMs = 5_000,
  idleTimeoutMs = 30_000 })` builds one `new SQL(...)` client (`Bun.sql`) and one Drizzle instance with
  the full schema, and returns `{ db, ping(timeoutMs = 5_000), close() }`. Nothing connects until the
  first query (Bun.sql connects lazily). `ping` runs `select 1` raced against a timer and throws
  `DbUnavailableError` on failure.
- **Why:** one factory gives every later entry the same pool defaults, timeouts and error mapping;
  callers pass the address in, so packages stay free of environment reads (FR-003) and tests inject
  their own database.
- **verify:** Bun.sql option names and units (`max`, `idleTimeout` and `connectionTimeout` in seconds
  per the Bun docs in `node_modules/.bun/bun-types@*/.../docs/`); the factory converts milliseconds.
- **Alternatives:** a module singleton reading `DATABASE_URL` (opens state on import; breaks FR-003 and
  test isolation); exporting only the schema and letting each app call `drizzle()` (every app repeats
  pool defaults, timeouts and error mapping).

## R3. "Database unavailable" and secrets

- **Decision:** `DbUnavailableError` (`code: "DB_UNAVAILABLE"`, `cause` kept) and
  `isDbUnavailable(err)`, which returns true for `DbUnavailableError` and for Bun.sql connection errors
  (connection refused, closed, timeout, authentication failure). Addresses in messages go through
  `redactUrl()`: `postgres://user@host:port/db`.
- **Why:** the failure policy says control-plane writes fail with an error when Postgres is down; R1.1
  needs to tell "down" (503) from "bad request" (4xx) without knowing Bun.sql's error codes.
- **verify:** the exact Bun.sql error `code` values for refused, closed, timed out and authentication
  failure (`ERR_POSTGRES_*`); the classifier table is tested with one case per code.

## R4. Migrations

- **Decision:**
  - Table definitions in `packages/db/src/schema/*.ts`, re-exported by `src/schema/index.ts`.
  - `drizzle-kit generate` (config `packages/db/drizzle.config.ts`, dialect `postgresql`, out
    `packages/db/migrations`) writes SQL files plus `meta/_journal.json`. Root script
    `bun run db:generate` (`bun run --cwd packages/db generate`); hand-written SQL migrations via
    `bun run db:generate --custom --name <x>`.
  - `migrate(database)` in `packages/db` takes a Postgres session advisory lock on a reserved
    connection (`sql.reserve()`), runs Drizzle's migrator on the pool, then unlocks and releases.
    Root script `bun run db:migrate` runs `packages/db/src/cli/migrate.ts`, which reads `DATABASE_URL`
    through `env()` in `packages/config`, prints the applied count and exits non-zero on failure.
  - History table: Drizzle's default `drizzle.__drizzle_migrations`.
- **Why (verified by reading drizzle-orm 0.45.4 `pg-core/dialect.js`):** the migrator creates the
  history table if missing, reads the newest applied migration, then applies every migration whose
  folder timestamp is newer **in one transaction**. So a failed run rolls back the whole run (FR-010),
  two concurrent runs without a lock would both read the same "last applied" and race (hence the
  advisory lock, FR-009), and a migration whose timestamp is older than the last applied one is
  skipped silently (hence the order check, FR-012).
- **Drift check (FR-011):** a unit test copies `packages/db/migrations` to a temp directory, runs
  `drizzle-kit generate` with `--out` pointing there, and fails if a new SQL file appears, with the
  message "schema and migrations disagree: run `bun run db:generate` and commit the result".
  `drizzle-kit generate` needs no database. **verify:** it runs under Bun (`bun x --bun drizzle-kit`)
  and finishes within the test's 30 s timeout.
- **Order check (FR-012):** a unit test reads `meta/_journal.json` and fails unless `entries[].when` is
  strictly increasing in `idx` order and every entry has its SQL file.
- **Not via `drizzle-kit migrate`:** it connects through a Node driver (`pg` or `postgres.js`), which
  FR-006 and CLAUDE.md forbid.
- **Alternatives:** a hand-rolled SQL runner (more code we own, no generation from table definitions);
  migrating on app startup (owner decision; rejected as default, see spec.md).

## R5. Outbox consumer: claim, handle and mark in one transaction

- **Decision:** `OutboxSource.drain(limit, handler)`. One transaction: `SET LOCAL lock_timeout = '5s'`,
  `SET LOCAL idle_in_transaction_session_timeout = <claimTimeoutMs>` (default 30 s); select unprocessed
  rows `ORDER BY id LIMIT n FOR UPDATE SKIP LOCKED`; return 0 without calling the handler when none;
  call the handler; `UPDATE outbox SET processed_at = now() WHERE id IN (...)`; commit; return the count.
  A handler error rolls back and rethrows.
- **Why:** row locks from `SKIP LOCKED` live only as long as their transaction, so claim and mark-done
  must be one transaction to keep pollers apart (spec Assumptions). `idle_in_transaction_session_timeout`
  bounds a stuck handler: the server ends the session and the locks go with it, so rows are offered
  again (FR-019). Design It Twice below.
- **Indexes:** a partial index on `(id) WHERE processed_at IS NULL` keeps the claim an index scan as
  processed rows accumulate.
- **verify:** that a `SET LOCAL` inside `db.transaction` applies to that transaction's connection with
  `drizzle-orm/bun-sql`, and that the session-timeout termination surfaces as an error from the commit.

## R6. Outbox poller

- **Decision:** `startOutboxPoller({ source, handler, log, batchSize = 100, intervalMs = 1_000,
  maxBackoffMs = 30_000, sleep })` returns `{ stop(): Promise<void> }`. Loop: drain; full batch → loop
  at once; partial or empty → sleep `intervalMs`; error → `log.warn` with `{ err: name, message,
  backoffMs }`, sleep `min(maxBackoffMs, 1_000 · 2^(failures−1))`, reset on success. `sleep` is
  injectable (default: abortable timer) so unit tests use a fake clock. `stop()` aborts the sleep, lets
  an in-flight drain finish, then resolves.
- **Why:** FR-020–FR-022. The polling interval (1 s) and an idle claim keep the poller's share of the
  < 30 s campaign-change-to-live budget around 1–2 s (SC-004), leaving 5–10 s of batching to R1.3.
- **Logger:** a structural `PollerLog` type (`warn`, `error`, `info` with message and fields) that
  `packages/obs` `Logger` satisfies, so `packages/db` does not depend on `packages/obs`.
- **Alternatives:** `every()` from `packages/obs` (fixed interval, no backoff or immediate re-drain, and a
  new package dependency); `LISTEN/NOTIFY` wake-ups (lower latency, but one more connection mode to test;
  not needed for a 30 s budget; can be added later behind the same poller).

## R7. Test doubles, contract test and temporary databases

- **Decision:** `packages/db/package.json` exports `"."` and `"./testing"`. `./testing` has
  `InMemoryOutbox` (implements `OutboxSource`, plus `append(row)` to seed rows and `rows` to inspect),
  `outboxSourceContract(name, makeFixture)` (registers `bun:test` cases) and `createTestDatabase()` /
  `dropStaleTestDatabases()`. `createTestDatabase()` connects with `DATABASE_URL`, creates
  `sirius_test_<epoch-ms>_<random>`, migrates it, and returns a `Database` with `drop()`, which runs
  `DROP DATABASE … WITH (FORCE)` (Postgres 13+; Compose runs 17). Stale cleanup drops prefixed databases
  whose embedded timestamp is older than one hour; the first `createTestDatabase()` call in a process runs
  it once, so a killed run's leftovers disappear on the next run.
- **Why:** constitution VII and docs/testing.md (doubles in a `testing` export; integration tests own
  their data). The poller claims every unprocessed row in its table, so per-test row prefixes are not
  enough; per-test databases are.
- **Contract test cases:** append order; batch limit; handler success marks processed; handler failure
  leaves rows; empty source does not call the handler; a second drain while the first holds rows gets
  disjoint rows (in-memory: simulated by draining from inside the handler); payload round trip;
  `createdAt` is ISO 8601; a non-JSON payload and an empty `aggregate`, `aggregateId` or `type` are
  rejected at append.
- **Alternatives:** doubles in `packages/testkit` (allowed, but the double implements a `packages/db`
  interface and the package's own `testing` export keeps them together); one shared database with
  `TRUNCATE` between tests (breaks parallel runs).

## R8. Enforcement checks

- **Decision:** unit tests in `packages/db/src/boundaries.test.ts`:
  - no non-test file (`*.ts`/`*.tsx` not ending in `.test.ts`, `.integration.test.ts`,
    `.contract.test.ts`) under `apps/*/src` or `packages/*/src` imports `@open-sirius/db/testing`
    (the package's own `src/testing/` is exempt);
  - `apps/{ad-server,rtb-gateway,tracker}/package.json` declare neither `@open-sirius/db` nor
    `drizzle-orm`;
  - no workspace `package.json` declares `pg`, `postgres` or `@types/pg` (FR-006).
- **Why:** turns constitution I and VII and the CLAUDE.md driver rule into failing tests.
- **Type-level check:** `appendOutbox` takes `DbTransaction`; a `// @ts-expect-error` line in a test
  passes the root `db` and must fail to type-check (**verify** that Drizzle's root database type is
  not assignable to its transaction type; if it is, `appendOutbox` takes a branded wrapper created
  only inside `database.transaction()`).

## R9. Failure behavior of new dependencies (Principle VI)

| Dependency | Slow | Down | Where tested |
|---|---|---|---|
| Postgres (from `packages/db` callers) | Queries wait up to Postgres's own limits; claim transactions are bounded by `lock_timeout` 5 s and the claim timeout 30 s | `ping` and `migrate` throw `DbUnavailableError` within the connect limit; producer writes reject (caller answers, failure policy row "Postgres"); the poller backs off 1 s → 30 s and resumes by itself | `src/*.integration.test.ts` with an address on a closed port, and a terminated backend for the poller |
| Postgres (from the migrate command) | Waits for the advisory lock while another run holds it | Exits non-zero within ~5 s with the redacted address | `migrate.integration.test.ts` |
| npm registry (installing Drizzle) | Install is slower | `bun install` fails; CI's install step fails red; no fallback | CI `clean-install` job (R0.1) |

No dependency is called per request on the hot path, so no circuit breaker is needed
(constitution VI applies to per-request dependencies). The existing ARCHITECTURE.md failure-policy row
"Postgres" covers the behavior; no new row.

## R10. Latency budget (Principle I)

No per-request code changes and no change to any budget. Hot-path apps never import `packages/db`
(R8 check). Control-plane budget "campaign change → live < 30 s": this entry's poller adds at most
one polling interval (1 s) plus one claim (expected < 50 ms on an idle database) per change.

## Design It Twice

Contracts whose home is `packages/db` (Principle V: "Postgres tables, outbox and job payloads"). Each
pass started from the requirement, not from the previous design.

### D1. Outbox consumer interface

Requirement: a consumer gets each committed row at least once, two consumers never hold the same row,
a crash or failure loses nothing, and the interface is implementable in memory for unit tests. Hide:
locking, `SKIP LOCKED`, timeouts, the processed column.

| Design | Surface | Hidden behavior | Error semantics | Testability | Trade-off |
|---|---|---|---|---|---|
| A. `claim(limit)` + `markDone(ids)` with a lease: claim sets `locked_until = now() + visibility` and a `claimed_by` | 2 methods, 2 extra columns | Lease expiry, reclaim | A crash waits out the lease; a slow handler can lose its lease and double-process while still running | Needs a clock in both implementations | Duplicates the R0.4 job table; adds processing columns; keeps today's method names |
| B. `drain(limit, handler)`: claim, handle, mark in one transaction | 1 method | Locks, `SKIP LOCKED`, timeouts, marking | Handler error rolls back and rethrows; crash releases locks at once | In-memory version is ~20 lines; same contract test for both | Holds a transaction (one pooled connection) while the handler runs, bounded by the claim timeout |
| C. `claim(limit)` returns a `Batch { rows, commit(), rollback() }` holding a reserved connection | 1 method + 3 on the batch | Locks; the caller owns commit | Forgotten `commit`/`rollback` leaks a connection until the timeout | Harder: the double must emulate pending batches | Most flexible (caller can commit after an async publish), most ways to misuse |

**Choice: B.** It has the smallest surface and hides the most; misuse (forgetting to mark, marking
without handling) is impossible. A loses because separate calls need a lease to be correct, which is
the job table's job (R0.4). C loses because it exposes transaction control for a flexibility no current
consumer needs; if R1.3 needs to commit only after a MinIO publish, it does that inside the handler.

### D2. Outbox producer API

Requirement: a row is saved if and only if the producer's change is saved (ADR 0004). Hide: the table
and its columns.

| Design | Surface | Error semantics | Trade-off |
|---|---|---|---|
| A. `appendOutbox(tx, row)`, typed to accept only a transaction | 1 function | Payload validation throws before commit; the caller's transaction rolls back | The type system enforces "same transaction" |
| B. `outbox.append(row)` on a store object (today's interface) | 1 method on an object | Same | Cannot express "same transaction" without a hidden ambient transaction |
| C. `withOutbox(db, async (tx, emit) => …)`: collects emitted rows and inserts them before commit | 1 wrapper | Same | Owns the transaction for the caller; nests awkwardly with other wrappers (R1.1's store, R0.8's session) |

**Choice: A.** B cannot prove atomicity; C takes over transaction ownership from the producer for no
gain. The in-memory double keeps a plain `append(row)` for seeding, which is test-only.

### D3. Migration entry point

Requirement: one way to bring a database up to date from tests, CI and operators, safe to repeat and to
overlap, with no Node driver.

| Design | Surface | Hidden behavior | Trade-off |
|---|---|---|---|
| A. `drizzle-kit migrate` CLI | none of ours | Everything | Needs `pg` or `postgres.js` (forbidden); no lock |
| B. `migrate(database)` wrapping Drizzle's `bun-sql` migrator with an advisory lock, plus a CLI | 1 function + 1 command | Lock, migrator, history table | We own ~30 lines and their tests |
| C. Own SQL runner reading `migrations/*.sql` | 1 function | Ordering, history, hashing | Re-implements Drizzle's journal; drifts from `drizzle-kit generate` |

**Choice: B.**

### D4. Database handle

Covered in R2: factory returning `{ db, ping, close }` (chosen) vs module singleton vs schema-only
export. The factory is the only one that keeps imports side-effect free and gives tests their own
database.

## Build-right closeout

```text
Principles applied: requirements fit (R0.3 scope; job table, auth tables, readiness and app wiring left
  to R0.4, R0.8, R0.5, R1.1, R1.3), dependency direction (db → config only; hot path never → db,
  checked), small public surface (one factory, one migrate, one append, one drain, one poller),
  side effects (no I/O on import; effects behind the handle), failure semantics (DbUnavailableError,
  bounded claims, capped backoff), security (no password in messages; tests own their databases),
  enforcement (drift, order, boundary, driver and type-level checks).
Required changes: none.
Enforcement gap: none for this entry. Proposed for the shared docs: generalise the "no production
  import of `/testing`" check to every package (R0.2's `@open-sirius/events/testing` is the next one).
Residual risk: Drizzle over Bun.sql is less used than over postgres.js (spike task, capabilities row);
  an edited, already-applied migration is not detected (append-only rule in packages/db/CLAUDE.md).
```
