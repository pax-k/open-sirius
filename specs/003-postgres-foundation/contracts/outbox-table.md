# Contract: `outbox` table

- **Home:** `packages/db` (constitution V: "Postgres tables, outbox and job payloads"). Defined in
  `packages/db/src/schema/outbox.ts`; DDL generated into `packages/db/migrations/0000_outbox.sql`.
  This draft moves there in tasks.md; afterwards the Drizzle definition is authoritative.
- **Providers:** the producer of each row type (R1.1: `campaign-api`), through `appendOutbox`.
- **Consumers:** R1.3 `snapshot-builder`, through `OutboxSource.drain` / `startOutboxPoller`.
- **Contract test:** `outboxSourceContract` in `@open-sirius/db/testing`
  ([db-package-api.md](db-package-api.md)); producers and consumers run it in their own entries.
- Rules: [data-model.md](../data-model.md#outbox). Choices: [research.md R5, D1, D2](../research.md).

## Expected DDL (what `drizzle-kit generate` must produce, modulo formatting)

```sql
CREATE TABLE "outbox" (
  "id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "aggregate" text NOT NULL,
  "aggregate_id" text NOT NULL,
  "type" text NOT NULL,
  "payload" jsonb NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "processed_at" timestamp with time zone,
  CONSTRAINT "outbox_aggregate_not_empty" CHECK (length("aggregate") > 0),
  CONSTRAINT "outbox_aggregate_id_not_empty" CHECK (length("aggregate_id") > 0),
  CONSTRAINT "outbox_type_not_empty" CHECK (length("type") > 0)
);
CREATE INDEX "outbox_pending_idx" ON "outbox" ("id") WHERE "processed_at" IS NULL;
```

## Queries the implementation runs

Claim (inside one transaction, after `SET LOCAL lock_timeout = '5s'` and
`SET LOCAL idle_in_transaction_session_timeout = '<claimTimeoutMs>ms'`):

```sql
SELECT id, aggregate, aggregate_id, type, payload, created_at
FROM outbox
WHERE processed_at IS NULL
ORDER BY id
LIMIT $1
FOR UPDATE SKIP LOCKED;
```

Mark (same transaction, only after the handler resolved):

```sql
UPDATE outbox SET processed_at = now() WHERE id = ANY($1) AND processed_at IS NULL;
```

Append (inside the producer's transaction):

```sql
INSERT INTO outbox (aggregate, aggregate_id, type, payload) VALUES ($1, $2, $3, $4);
```

## Guarantees

- At-least-once delivery to a successful handler; exactly-once marking.
- No row is held by two claimers at once.
- Order: ascending `id` among rows claimable at claim time; no global commit order.
- A row is visible to claimers only after its producer's transaction commits.

## Compatibility

Adding a nullable processing column (for example `attempts`) is a compatible change in a new migration.
Renaming or removing a column, or changing a guarantee above, is breaking: it needs a new plan and the
contract test updated on both sides.
