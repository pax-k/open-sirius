# Contract: `@open-sirius/db` job API

- **Home:** `packages/db` (constitution V: "Postgres tables, outbox and job payloads"). Tasks in tasks.md
  move this draft into `packages/db/src/jobs/*.ts`, `packages/db/src/schema/jobs.ts` and
  `packages/db/src/testing/*.ts`; afterwards the code and its TSDoc are authoritative and this file is
  history.
- **Builds on R0.3** ([db-package-api.md](../../003-postgres-foundation/contracts/db-package-api.md)):
  `Database`, `Db`, `DbTransaction`, `isDbUnavailable`, `PollerLog`, `createTestDatabase`. None is
  redefined here.
- **Replaces** today's `JobQueue` (`enqueue(kind, payload, runAt)`, `claim(kind, limit, now)`,
  `complete(id)`, `fail(id, error, now)`) and `Job` (`runAt: number`, `lastError?`), which no code
  imports. `JobState` is kept unchanged.
- Choices: [research.md R3–R7, D2–D4](../research.md).

## Main export `@open-sirius/db` (additions)

```ts
export { jobs } from "./schema/jobs";   // Drizzle table, also in `schema`

// ── Kinds ──────────────────────────────────────────────────────────────────
/** `^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*$`, at most 64 characters. Same pattern as the check constraint. */
export const JOB_KIND_PATTERN: RegExp;
export interface JobKind<P> {
  readonly name: string;
  /** Throws when the payload does not match the kind. */
  parse(payload: unknown): P;
}
/** Throws JobValidationError("kind") when `name` breaks the pattern. Zod schemas satisfy `schema`. */
export function defineJobKind<P>(name: string, schema: { parse(input: unknown): P }): JobKind<P>;

// ── Limits ─────────────────────────────────────────────────────────────────
export const JOB_LIMITS: {
  readonly payloadBytes: 65_536;
  readonly resultBytes: 65_536;
  readonly keyLength: 200;
  readonly kindLength: 64;
  readonly lastErrorLength: 2_048;
  readonly maxAttempts: { readonly min: 1; readonly max: 100; readonly default: 5 };
};

// ── Errors ─────────────────────────────────────────────────────────────────
export class JobValidationError extends Error {
  readonly code: "JOB_INVALID";
  /** "kind" | "key" | "payload" | "maxAttempts" | "runAt" | "result" | "worker" | "limit" | "visibilityTimeoutMs" */
  readonly field: string;
}
/** The claim token no longer matches a running, unexpired job: another worker owns it, or it is finished. */
export class JobClaimLostError extends Error {
  readonly code: "JOB_CLAIM_LOST";
  readonly jobId: number;
}
/** Throw from a handler (or pass `permanent: true` to fail) to make the job dead at once. */
export class PermanentJobError extends Error {
  constructor(message: string, options?: { cause?: unknown });
}
/** Recorded as the last error when the worker loop's handler time limit passes. */
export class JobTimeoutError extends Error {
  readonly timeoutMs: number;
}

// ── Producer side ──────────────────────────────────────────────────────────
export type DbExecutor = Db | DbTransaction;
export interface NewJob<P = unknown> {
  kind: JobKind<P> | string;
  payload: P;
  /** Unique per kind for ever when given; a repeat enqueue returns the existing job. */
  key?: string;
  /** Earliest claim time; default now (server time). */
  runAt?: Date;
  /** 1–100; default 5. */
  maxAttempts?: number;
}
export interface EnqueueResult {
  id: number;
  /** false when a job with this kind and key already existed (in any state). */
  created: boolean;
}
/**
 * Inserts one job through `executor`. Pass the producer's transaction to make the job atomic with its
 * change. Validates (JobValidationError) before writing; with a JobKind, runs `kind.parse(payload)` first.
 * Database errors propagate unchanged (`isDbUnavailable` classifies them).
 */
export function enqueueJob<P>(executor: DbExecutor, job: NewJob<P>): Promise<EnqueueResult>;

// ── Worker side ────────────────────────────────────────────────────────────
export type JobState = "queued" | "running" | "done" | "dead"; // unchanged

export interface Job {
  id: number;
  kind: string;
  key: string | null;
  payload: unknown;
  state: JobState;
  attempts: number;       // includes the current claim
  maxAttempts: number;
  lastError: string | null;
  /** ISO 8601 */
  createdAt: string;
}
export interface ClaimedJob extends Job {
  state: "running";
  claimToken: string;
  /** ISO 8601, server clock */
  claimExpiresAt: string;
}

export interface ClaimOptions {
  kind: string;
  /** 1–1,000 */
  limit: number;
  /** Recorded as locked_by; 1–200 characters, for example `media-worker@host:pid`. */
  worker: string;
  /** 1_000–3_600_000; default 60_000 */
  visibilityTimeoutMs?: number;
}
export interface ClaimResult {
  /** Sorted by id. */
  jobs: ClaimedJob[];
  /** Expired claims with no attempts left that this claim moved to dead (for logging). */
  died: Array<{ id: number; kind: string; attempts: number }>;
}

export interface BackoffPolicy {
  baseMs: number;   // default 10_000
  capMs: number;    // default 3_600_000
}
export const DEFAULT_BACKOFF: BackoffPolicy;
/** Pure: after attempt n, uniform in [d/2, d] with d = min(capMs, baseMs · 2^(n−1)); `random` in [0, 1). */
export function backoffDelayMs(attempt: number, policy: BackoffPolicy, random: () => number): number;

export interface FailOptions {
  /** Dead at once. Default false. */
  permanent?: boolean;
  /** Default DEFAULT_BACKOFF. */
  backoff?: BackoffPolicy;
}
export type FailResult =
  | { state: "queued"; /** ISO 8601, server clock */ retryAt: string }
  | { state: "dead" };

/** Worker-side operations. Implemented by postgresJobQueue and, for tests, InMemoryJobQueue. */
export interface JobQueue {
  claim(options: ClaimOptions): Promise<ClaimResult>;
  /** Moves the claim's expiry to now + visibilityTimeoutMs. Returns the new expiry (ISO 8601). Throws JobClaimLostError. */
  extend(job: Pick<ClaimedJob, "id" | "claimToken">, visibilityTimeoutMs: number): Promise<string>;
  /** `result` must survive a JSON round trip and be ≤ 64 KiB. Throws JobClaimLostError. */
  complete(job: Pick<ClaimedJob, "id" | "claimToken">, result?: unknown): Promise<void>;
  /** Records `error` (message truncated to 2,048 characters). Throws JobClaimLostError. */
  fail(job: Pick<ClaimedJob, "id" | "claimToken" | "attempts">, error: unknown, options?: FailOptions): Promise<FailResult>;
}

export function postgresJobQueue(
  database: Database,
  options?: {
    lockTimeoutMs?: number;      // default 5_000
    statementTimeoutMs?: number; // default 5_000
    random?: () => number;       // default Math.random; used by backoffDelayMs
  },
): JobQueue;

// ── Worker loop ────────────────────────────────────────────────────────────
export interface JobHandlerContext {
  job: ClaimedJob;
  /** Aborted on handler timeout or lost claim. */
  signal: AbortSignal;
}
/** Resolve (optionally with a JSON result) to complete; throw to fail; throw PermanentJobError to kill. */
export type JobHandler<P> = (payload: P, context: JobHandlerContext) => Promise<unknown>;

export interface JobWorkerOptions<P> {
  queue: JobQueue;
  kind: JobKind<P>;
  handler: JobHandler<P>;
  worker: string;
  log: PollerLog;                 // from R0.3
  concurrency?: number;           // default 1, 1–100
  visibilityTimeoutMs?: number;   // default 60_000; extended every visibilityTimeoutMs / 3
  handlerTimeoutMs?: number;      // default 900_000
  pollIntervalMs?: number;        // default 1_000
  maxClaimBackoffMs?: number;     // default 30_000; claim failures wait min(max, 1_000 · 2^(n−1))
  backoff?: BackoffPolicy;        // passed to fail; default DEFAULT_BACKOFF
  /** Injectable for tests. Resolves after ms, or early when signal aborts. */
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
  /** Injectable for tests; epoch ms. Used for heartbeat and timeout scheduling only. */
  now?: () => number;
}
export interface JobWorker {
  /** Stops claiming; resolves after every in-flight handler finished and its outcome was recorded or abandoned. Idempotent. */
  stop(): Promise<void>;
}
/** Starts the loop. Nothing starts on import. */
export function startJobWorker<P>(options: JobWorkerOptions<P>): JobWorker;
```

Log lines (fields only; never payloads, results or connection URLs):

| Event | Level | Message | Fields |
|---|---|---|---|
| Claim failed | `warn` | `job claim failed` | `kind`, `err` (error name), `message`, `unavailable`, `failures`, `backoffMs` |
| Recovered after failures | `info` | `job claim recovered` | `kind`, `failures` |
| Job failed, will retry | `warn` | `job failed` | `kind`, `jobId`, `attempts`, `retryAt`, `err`, `message` |
| Job dead | `error` | `job dead` | `kind`, `jobId`, `attempts`, `reason` (`failed`, `permanent`, `timeout`, `visibility timeout expired`), `message` |
| Handler timed out | `warn` | `job handler timed out` | `kind`, `jobId`, `timeoutMs` |
| Claim lost | `warn` | `job claim lost` | `kind`, `jobId` |
| Outcome not recorded before claim expiry | `error` | `job outcome not recorded` | `kind`, `jobId`, `err`, `message` |
| Stopped | `info` | `job worker stopped` | `kind` |

## Test-only export `@open-sirius/db/testing` (additions)

Never imported by production code (R0.3's check in `packages/db/src/boundaries.test.ts`).

```ts
/** Test double (moved from the main export; no MOCK marker). Same rules as the jobs table. */
export class InMemoryJobQueue implements JobQueue {
  constructor(options?: { now?: () => number /* epoch ms, default Date.now */; random?: () => number });
  /** Same validation and key dedupe as enqueueJob. */
  enqueue<P>(job: NewJob<P>): Promise<EnqueueResult>;
  claim(options: ClaimOptions): Promise<ClaimResult>;
  extend(job: Pick<ClaimedJob, "id" | "claimToken">, visibilityTimeoutMs: number): Promise<string>;
  complete(job: Pick<ClaimedJob, "id" | "claimToken">, result?: unknown): Promise<void>;
  fail(job: Pick<ClaimedJob, "id" | "claimToken" | "attempts">, error: unknown, options?: FailOptions): Promise<FailResult>;
  /** Inspection snapshot of one job, as JobInspection. */
  inspect(id: number): JobInspection | undefined;
}

export interface JobInspection {
  state: JobState;
  attempts: number;
  maxAttempts: number;
  lastError: string | null;
  result: unknown;
  /** visible_at − now in ms (negative when already visible). */
  visibleInMs: number;
  finished: boolean;
}

export interface JobQueueFixture {
  queue: JobQueue;
  /** Commits one job the way a producer would. */
  enqueue<P>(job: NewJob<P>): Promise<EnqueueResult>;
  /** Makes `ms` pass for every time comparison (in memory: clock; Postgres: shifts visible_at back). */
  advance(ms: number): Promise<void>;
  inspect(id: number): Promise<JobInspection>;
  cleanup(): Promise<void>;
}
/** Registers bun:test cases checking the guarantees in jobs-table.md against `make()`. */
export function jobQueueContract(name: string, make: () => Promise<JobQueueFixture>): void;
/** Postgres fixture on a fresh createTestDatabase(); used by the integration run and by consuming entries. */
export function postgresJobQueueFixture(options?: Parameters<typeof postgresJobQueue>[1]): Promise<JobQueueFixture>;
```
