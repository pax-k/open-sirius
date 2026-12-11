# Contract: `@open-sirius/db` API

- **Home:** `packages/db` (constitution V: "Postgres tables, outbox and job payloads"; the adapter
  surface ships with them). Tasks in tasks.md move this draft into `packages/db/src/*.ts`; afterwards
  the code and its TSDoc are authoritative and this file is history.
- Choices: [research.md R2–R8 and Design It Twice](../research.md).
- Replaces today's `Outbox` interface (`append`/`claim`/`markDone`) and `OUTBOX_CLAIM_SQL`, which no
  code imports. `JobState`, `Job`, `JobQueue` and `InMemoryJobQueue` stay unchanged for R0.4.

## Main export `@open-sirius/db`

```ts
import type { BunSQLDatabase } from "drizzle-orm/bun-sql";
import * as schema from "./schema";

export { schema };
export { outbox } from "./schema/outbox";

/** Drizzle database over Bun.sql with every table in `schema`. */
export type Db = BunSQLDatabase<typeof schema>;
/** The transaction handle `db.transaction(fn)` passes to `fn`. Not assignable from `Db`. */
export type DbTransaction = Parameters<Parameters<Db["transaction"]>[0]>[0];

export interface DatabaseOptions {
  /** postgres://user:password@host:port/database */
  url: string;
  maxConnections?: number;   // default 10
  connectTimeoutMs?: number; // default 5_000
  idleTimeoutMs?: number;    // default 30_000
}

export interface Database {
  readonly db: Db;
  /** Resolves when `select 1` succeeds within `timeoutMs` (default 5_000); else throws DbUnavailableError. */
  ping(timeoutMs?: number): Promise<void>;
  /** Closes every pooled connection. Idempotent. */
  close(): Promise<void>;
}

/** Opens nothing until the first query. Reads no environment. */
export function createDatabase(options: DatabaseOptions): Database;

export class DbUnavailableError extends Error {
  readonly code: "DB_UNAVAILABLE";
  /** Redacted address: postgres://user@host:port/database */
  readonly address: string;
  constructor(address: string, options?: { cause?: unknown });
}
/** True for DbUnavailableError and for Bun.sql connection, timeout and authentication errors. */
export function isDbUnavailable(err: unknown): boolean;
/** postgres://user:secret@h:5432/db → postgres://user@h:5432/db */
export function redactUrl(url: string): string;

// Migrations
export interface MigrateResult { applied: number }
/**
 * Applies every pending migration from packages/db/migrations in one transaction, holding a Postgres
 * advisory lock (key MIGRATION_LOCK_KEY) on a reserved connection so overlapping runs serialise.
 */
export function migrate(database: Database, options?: { migrationsFolder?: string }): Promise<MigrateResult>;
export const MIGRATION_LOCK_KEY: bigint; // fixed constant, documented next to it

// Outbox: rows (shape unchanged from today)
export interface OutboxRow {
  id: number;
  aggregate: string;
  aggregateId: string;
  type: string;
  payload: unknown;
  /** ISO 8601 */
  createdAt: string;
}
export type NewOutboxRow = Omit<OutboxRow, "id" | "createdAt">;

// Outbox: producer side
/** Inserts one row inside the caller's transaction. Throws (before commit) if the payload is not JSON. */
export function appendOutbox(tx: DbTransaction, row: NewOutboxRow): Promise<void>;

// Outbox: consumer side
export type OutboxHandler = (rows: readonly OutboxRow[]) => Promise<void>;
export interface OutboxSource {
  /**
   * Claims up to `limit` unprocessed rows (ascending id, skipping rows another claimer holds), calls
   * `handler` once if any were claimed, and marks them processed only if it resolves. Returns the
   * number of rows handled; 0 means none were claimable and the handler was not called. A handler
   * error is rethrown and leaves the rows unprocessed.
   */
  drain(limit: number, handler: OutboxHandler): Promise<number>;
}
export function postgresOutbox(
  database: Database,
  options?: { claimTimeoutMs?: number /* 30_000 */; lockTimeoutMs?: number /* 5_000 */ },
): OutboxSource;

// Outbox: poller
/** Structural subset of packages/obs Logger. */
export interface PollerLog {
  info(msg: string, fields?: Record<string, unknown>): void;
  warn(msg: string, fields?: Record<string, unknown>): void;
  error(msg: string, fields?: Record<string, unknown>): void;
}
export interface OutboxPollerOptions {
  source: OutboxSource;
  handler: OutboxHandler;
  log: PollerLog;
  batchSize?: number;     // default 100
  intervalMs?: number;    // default 1_000
  maxBackoffMs?: number;  // default 30_000; failures wait min(max, 1_000 · 2^(n−1))
  /** Injectable for tests. Resolves after ms, or early when signal aborts. */
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
}
export interface OutboxPoller {
  /** Stops claiming; resolves after the in-flight drain committed or rolled back. Idempotent. */
  stop(): Promise<void>;
}
/** Starts the loop. Nothing starts on import. */
export function startOutboxPoller(options: OutboxPollerOptions): OutboxPoller;
```

Log lines (fields only; never the URL with password, never payloads):

| Event | Level | Message | Fields |
|---|---|---|---|
| Drain failed | `warn` | `outbox drain failed` | `err` (error name), `message`, `unavailable` (`isDbUnavailable`), `failures`, `backoffMs` |
| Recovered after failures | `info` | `outbox drain recovered` | `failures` |
| Stopped | `info` | `outbox poller stopped` | none |

## Test-only export `@open-sirius/db/testing`

Never imported by production code (unit check in `packages/db/src/boundaries.test.ts`).

```ts
/** Test double (moved from the main export; no MOCK marker). */
export class InMemoryOutbox implements OutboxSource {
  /** Seeds a row as if a producer's transaction had committed. Same payload check as appendOutbox. */
  append(row: NewOutboxRow): Promise<void>;
  drain(limit: number, handler: OutboxHandler): Promise<number>;
  /** Inspection: every row with its processed flag. */
  readonly rows: ReadonlyArray<OutboxRow & { processed: boolean }>;
}

export interface OutboxFixture {
  source: OutboxSource;
  /** Commits one row the way a producer would. */
  append(row: NewOutboxRow): Promise<void>;
  cleanup(): Promise<void>;
}
/** Registers bun:test cases checking the guarantees in outbox-table.md against `make()`. */
export function outboxSourceContract(name: string, make: () => Promise<OutboxFixture>): void;

export const TEST_DATABASE_PREFIX = "sirius_test_";
/**
 * Creates `sirius_test_<epochMs>_<random>` on DATABASE_URL's server and migrates it (unless
 * `migrate: false`). The first call in a process also runs dropStaleTestDatabases() once.
 */
export function createTestDatabase(
  options?: { migrate?: boolean /* default true */ },
): Promise<Database & { readonly url: string; drop(): Promise<void> }>;
/** Drops prefixed databases whose epochMs is more than `olderThanMs` (default 3_600_000) old. */
export function dropStaleTestDatabases(olderThanMs?: number): Promise<number>;
```

`package.json` exports:

```json
{ ".": "./src/index.ts", "./testing": "./src/testing/index.ts" }
```

## Repository commands

| Command | Runs | Needs | Exit |
|---|---|---|---|
| `bun run db:generate` | `bun run --cwd packages/db generate` → `drizzle-kit generate` (append `--custom --name <x>` for hand-written SQL) | Nothing | Non-zero on a schema error |
| `bun run db:migrate` | `packages/db/src/cli/migrate.ts` against `DATABASE_URL` | Postgres reachable | 0 with `applied N migrations`; non-zero with the redacted address or the database error |

Local setup after `bun run infra:up`: `bun run db:migrate`. Integration tests do not need it (each
creates its own database). CI needs no new job.
