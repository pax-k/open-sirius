# Contract: `jobs` table

- **Home:** `packages/db` (constitution V: "Postgres tables, outbox and job payloads"). Defined in
  `packages/db/src/schema/jobs.ts`; DDL generated with R0.3's `bun run db:generate --name jobs` into
  the next migration file (`packages/db/migrations/NNNN_jobs.sql`, after `0000_outbox.sql` and any
  migration merged before it). This draft moves there in tasks.md; afterwards the Drizzle definition is
  authoritative and this file is history.
- **Providers (rows):** the producer of each job kind, through `enqueueJob` (R4.1 `campaign-api`, R2.5
  `billing`, R5.4 `onboarding`).
- **Consumers (processing fields):** the workers of each kind, through `JobQueue` / `startJobWorker`
  (R4.1 `media-worker`, R2.5 `billing`, R5.4 `onboarding`).
- **Contract test:** `jobQueueContract` in `@open-sirius/db/testing`
  ([job-queue-api.md](job-queue-api.md)); each consuming entry runs its worker against it or against the
  in-memory double it checks.
- Rules: [data-model.md](../data-model.md#job). Choices: [research.md R1–R4, D1, D2](../research.md).

## Expected DDL (what `drizzle-kit generate` must produce, modulo formatting)

```sql
CREATE TABLE "jobs" (
  "id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "kind" text NOT NULL,
  "key" text,
  "payload" jsonb NOT NULL,
  "max_attempts" integer DEFAULT 5 NOT NULL,
  "state" text DEFAULT 'queued' NOT NULL,
  "attempts" integer DEFAULT 0 NOT NULL,
  "visible_at" timestamp with time zone DEFAULT now() NOT NULL,
  "claim_token" uuid,
  "locked_by" text,
  "last_error" text,
  "result" jsonb,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "finished_at" timestamp with time zone,
  CONSTRAINT "jobs_kind_format" CHECK (length("kind") <= 64 AND "kind" ~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*$'),
  CONSTRAINT "jobs_key_length" CHECK ("key" IS NULL OR length("key") BETWEEN 1 AND 200),
  CONSTRAINT "jobs_max_attempts_range" CHECK ("max_attempts" BETWEEN 1 AND 100),
  CONSTRAINT "jobs_state_values" CHECK ("state" IN ('queued', 'running', 'done', 'dead')),
  CONSTRAINT "jobs_attempts_range" CHECK ("attempts" BETWEEN 0 AND "max_attempts"),
  CONSTRAINT "jobs_claim_matches_state" CHECK (("state" = 'running') = ("claim_token" IS NOT NULL)),
  CONSTRAINT "jobs_finished_matches_state" CHECK (("state" IN ('done', 'dead')) = ("finished_at" IS NOT NULL)),
  CONSTRAINT "jobs_locked_by_length" CHECK ("locked_by" IS NULL OR length("locked_by") BETWEEN 1 AND 200),
  CONSTRAINT "jobs_last_error_length" CHECK ("last_error" IS NULL OR length("last_error") <= 2048)
);
CREATE INDEX "jobs_ready_idx" ON "jobs" ("kind", "visible_at", "id") WHERE "state" IN ('queued', 'running');
CREATE UNIQUE INDEX "jobs_kind_key_uq" ON "jobs" ("kind", "key") WHERE "key" IS NOT NULL;
```

## Queries the implementation runs

All durations arrive in milliseconds and are applied on the server: `now() + make_interval(secs => $ms / 1000.0)`.
Each queue operation runs in its own transaction, opened with
`SET LOCAL lock_timeout = '<lockTimeoutMs>ms'` and `SET LOCAL statement_timeout = '<statementTimeoutMs>ms'`
(defaults 5 s each).

Enqueue (in the caller's transaction or on the root handle; no `SET LOCAL`):

```sql
INSERT INTO jobs (kind, key, payload, max_attempts, visible_at)
VALUES ($kind, $key, $payload, $maxAttempts, COALESCE($runAt, now()))
ON CONFLICT (kind, key) WHERE key IS NOT NULL DO NOTHING
RETURNING id;
-- only when a key was given and nothing was returned:
SELECT id FROM jobs WHERE kind = $kind AND key = $key;
```

Claim (one transaction; both statements):

```sql
-- 1. expired claims with no attempts left go dead
WITH expired AS (
  SELECT id FROM jobs
  WHERE kind = $kind AND state = 'running' AND visible_at <= now() AND attempts >= max_attempts
  FOR UPDATE SKIP LOCKED
)
UPDATE jobs j
SET state = 'dead', claim_token = NULL, last_error = 'visibility timeout expired',
    finished_at = now(), updated_at = now()
FROM expired WHERE j.id = expired.id
RETURNING j.id, j.kind, j.attempts;

-- 2. claim ready jobs
WITH ready AS (
  SELECT id FROM jobs
  WHERE kind = $kind AND state IN ('queued', 'running') AND visible_at <= now() AND attempts < max_attempts
  ORDER BY visible_at, id
  LIMIT $limit
  FOR UPDATE SKIP LOCKED
)
UPDATE jobs j
SET state = 'running', attempts = j.attempts + 1, claim_token = gen_random_uuid(), locked_by = $worker,
    visible_at = now() + make_interval(secs => $visibilityMs / 1000.0), updated_at = now()
FROM ready WHERE j.id = ready.id
RETURNING j.id, j.kind, j.key, j.payload, j.state, j.attempts, j.max_attempts, j.last_error,
          j.created_at, j.claim_token, j.visible_at;
```

Extend:

```sql
UPDATE jobs SET visible_at = now() + make_interval(secs => $visibilityMs / 1000.0), updated_at = now()
WHERE id = $id AND claim_token = $token AND state = 'running' AND visible_at > now()
RETURNING visible_at;
```

Complete:

```sql
UPDATE jobs SET state = 'done', result = $result, claim_token = NULL, finished_at = now(), updated_at = now()
WHERE id = $id AND claim_token = $token AND state = 'running' AND visible_at > now()
RETURNING id;
```

Fail (`$dead` is true when the failure is permanent; the `attempts >= max_attempts` test is done in SQL):

```sql
UPDATE jobs SET
  last_error = $error,
  claim_token = NULL,
  updated_at = now(),
  state       = CASE WHEN $dead OR attempts >= max_attempts THEN 'dead' ELSE 'queued' END,
  finished_at = CASE WHEN $dead OR attempts >= max_attempts THEN now() ELSE NULL END,
  visible_at  = CASE WHEN $dead OR attempts >= max_attempts THEN visible_at
                     ELSE now() + make_interval(secs => $backoffMs / 1000.0) END
WHERE id = $id AND claim_token = $token AND state = 'running' AND visible_at > now()
RETURNING state, visible_at;
```

Zero rows returned by extend, complete or fail means the claim was lost (`JobClaimLostError`).

## Guarantees

- A job is visible to claims only after its producer's transaction commits.
- At most one unexpired claim per job; a stale claim token can change nothing.
- A job is claimed at most `max_attempts` times; it ends `done` or `dead`, or stays `queued` if no worker
  of its kind runs.
- At-least-once execution: a job may run again after a lost completion or an expired claim, possibly
  overlapping a handler that outlived its claim.
- Order: oldest `visible_at` first (then `id`) among claimable jobs of a kind at claim time; no strict
  order, and no order within a returned batch.
- All times are the database server's.

## Compatibility

Adding a nullable column (for example `priority`) or a new kind is compatible. Renaming or removing a
column, changing a state value, a check constraint's meaning or a guarantee above is breaking: it needs a
new plan and the contract test updated on both sides.
