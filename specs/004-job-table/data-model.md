# Data model: Job table (R0.4)

One new piece of state in Postgres: the `jobs` table. Its exact DDL and queries are in
[contracts/jobs-table.md](contracts/jobs-table.md); this file gives the rules. Choices:
[research.md R1–R4](research.md).

## Job

Table `public.jobs`. Home: `packages/db` (`src/schema/jobs.ts`). One row per unit of background work.

| Field | Column | Type | Set by | Rules |
|---|---|---|---|---|
| `Job.id` | `id` | `bigint`, generated always as identity, primary key | Postgres | Ascending; read as a JS `number` (safe below 2^53) |
| `Job.kind` | `kind` | `text not null` | Producer, at insert | 1–64 characters matching `^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*$` (check `jobs_kind_format`); one constant `JOB_KIND_PATTERN` used by TypeScript validation and the check. Each kind has one producer app (constitution III) |
| `Job.key` | `key` | `text null` | Producer, at insert | Null, or 1–200 characters (check `jobs_key_length`). Unique per kind across every state when not null (unique index `jobs_kind_key_uq` on `(kind, key) WHERE key IS NOT NULL`) |
| `Job.payload` | `payload` | `jsonb not null` | Producer, at insert | Survives `JSON.parse(JSON.stringify(v))` deep-equal; serialized size ≤ 65,536 UTF-8 bytes (checked before insert, not by the database). With a `JobKind`, `kind.parse(payload)` must succeed. Never updated |
| `Job.maxAttempts` | `max_attempts` | `integer not null default 5` | Producer, at insert | 1–100 (check `jobs_max_attempts_range`). Never updated |
| `Job.state` | `state` | `text not null default 'queued'` | Worker (processing field) | One of `queued`, `running`, `done`, `dead` (check `jobs_state_values`) |
| `Job.attempts` | `attempts` | `integer not null default 0` | Worker (processing field) | `0 ≤ attempts ≤ max_attempts` (check `jobs_attempts_range`); incremented by one at each claim, never otherwise |
| `Job.visibleAt` | `visible_at` | `timestamptz not null default now()` | Producer at insert (earliest start, `runAt`); worker afterwards (processing field) | `queued`: earliest claim time (start or backoff end). `running`: claim expiry. `done`/`dead`: unchanged from the last transition, meaningless |
| `Job.claimToken` | `claim_token` | `uuid null` | Worker (processing field) | Not null if and only if `state = 'running'` (check `jobs_claim_matches_state`); a new `gen_random_uuid()` at each claim |
| `Job.lockedBy` | `locked_by` | `text null` | Worker (processing field) | Worker name of the latest claim, 1–200 characters; kept after the job leaves `running` for inspection |
| `Job.lastError` | `last_error` | `text null` | Worker (processing field) | At most 2,048 characters (longer messages are truncated before the update; check `jobs_last_error_length`). Set by fail and by expiry-to-dead (`visibility timeout expired`) |
| `Job.result` | `result` | `jsonb null` | Worker (processing field) | Set only by complete; JSON round trip and ≤ 65,536 bytes checked before the update |
| `Job.createdAt` | `created_at` | `timestamptz not null default now()` | Postgres | Never updated |
| `Job.updatedAt` | `updated_at` | `timestamptz not null default now()` | Worker (processing field) | Set to `now()` by every worker update |
| `Job.finishedAt` | `finished_at` | `timestamptz null` | Worker (processing field) | Not null if and only if `state IN ('done','dead')` (check `jobs_finished_matches_state`) |

Indexes: `jobs_ready_idx` on `(kind, visible_at, id) WHERE state IN ('queued','running')`;
`jobs_kind_key_uq` (unique) on `(kind, key) WHERE key IS NOT NULL`.

### State transitions

```text
            enqueue
               │
               ▼
 ┌────────► queued ──claim──► running ──complete──► done
 │                              │  │
 │   fail (attempts left,       │  ├──fail (last attempt or permanent)──► dead
 │   not permanent)             │  │
 └──────────────────────────────┘  └──expired, attempts left: claim again (stays running, new token)
                                      expired, no attempts left: next claim of the kind ──► dead
```

- `queued → running` (claim): `attempts + 1`, new `claim_token`, `locked_by`, `visible_at = now() + visibility`.
- `running → running` (reclaim after expiry): same as claim; the old token stops working.
- `running → running` (extend): `visible_at = now() + visibility`; same token.
- `running → done` (complete): `result`, `finished_at`, `claim_token = null`.
- `running → queued` (fail, attempts left, not permanent): `last_error`, `visible_at = now() + backoff`,
  `claim_token = null`.
- `running → dead` (fail on last attempt or permanent; or expired with no attempts left): `last_error`,
  `finished_at`, `claim_token = null`.
- `done` and `dead` are final in this entry (no requeue; see spec Open decisions).

Every worker transition except the expiry sweep requires the current `claim_token`, `state = 'running'`
and `visible_at > now()`; otherwise it changes nothing and reports `JobClaimLostError`.

### Writers (constitution III)

- **Rows:** each kind has exactly one producer app, which inserts rows through `enqueueJob` and never
  updates them. Today: none. Planned (ARCHITECTURE.md State and counters, row "Job table"):
  `campaign-api` (transcode, R4.1), `billing` (daily close, R2.5), `onboarding` (backfill and sync, R5.4).
- **Processing fields** (`state`, `attempts`, `visible_at` after insert, `claim_token`, `locked_by`,
  `last_error`, `result`, `updated_at`, `finished_at`): changed only by the workers of that kind through
  `JobQueue` (`media-worker` for transcode, `billing` for the close, `onboarding` for backfill and sync).
- The existing ARCHITECTURE.md row stays correct; task T034 lists the processing fields there as above.

## Job kind (in-process, not stored)

`JobKind<P> = { readonly name: string; parse(payload: unknown): P }`, created by `defineJobKind(name,
schema)`. `name` follows `Job.kind`'s rules. Defined in `packages/db/src/jobs/kinds/` by the entry that
produces the kind; none in this entry.

## In-process types (TypeScript, home `packages/db`)

Exact signatures: [contracts/job-queue-api.md](contracts/job-queue-api.md).

- `JobState` (kept from today): `"queued" | "running" | "done" | "dead"`.
- `Job`: `id`, `kind`, `key`, `payload`, `state`, `attempts`, `maxAttempts`, `lastError`, `createdAt`
  (ISO 8601). Replaces today's `Job` (`runAt: number`, `lastError?`).
- `ClaimedJob`: `Job` plus `claimToken` and `claimExpiresAt` (ISO 8601, server time).
- `NewJob<P>`, `EnqueueResult`, `ClaimOptions`, `ClaimResult`, `FailOptions`, `FailResult`,
  `BackoffPolicy`.
