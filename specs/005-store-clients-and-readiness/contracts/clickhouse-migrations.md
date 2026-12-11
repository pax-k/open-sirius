# Contract: ClickHouse migrations

- **Home:** `infra/clickhouse/` (constitution V: "ClickHouse tables: `infra/clickhouse/` migrations").
  The runner lives in `packages/stores` ([stores-package-api.md](stores-package-api.md)); the files and
  their rules live in `infra/clickhouse/migrations/` with a `README.md` that tasks create from this draft.
- **Consumers:** R1.9 (raw tables, Kafka engine, rollups), R2.5 and R2.6 (billing and revenue queries),
  CI and every developer's setup.
- **Choice and alternatives:** [research.md R6](../research.md#r6-clickhouse-migrations).

## Files

- Path: `infra/clickhouse/migrations/NNNN_snake_name.sql`, matching `^\d{4}_[a-z0-9_]+\.sql$`. Numbers
  start at `0001`, are unique and are applied in ascending file-name order.
- Exactly one SQL statement per file (ClickHouse's HTTP interface rejects multi-statement bodies). A
  trailing `;` and SQL comments are allowed.
- Use idempotent forms (`CREATE TABLE IF NOT EXISTS`, `ALTER TABLE … ADD COLUMN IF NOT EXISTS`), because
  ClickHouse DDL is not transactional and a run can stop between applying a file and recording it.
- Use unqualified table names: the runner sets the target database, so tests can migrate a temporary
  database.
- Applied files are append-only: a fix is a new file. Editing an applied file stops every later run.
- Any other file in the folder except `README.md` and `.gitkeep` is an error (`bad-name`).

## History table (in the target database)

```sql
CREATE TABLE IF NOT EXISTS schema_migrations
(
    name       String,
    checksum   FixedString(64),          -- SHA-256 hex of the file bytes
    applied_at DateTime64(3, 'UTC')
)
ENGINE = MergeTree
ORDER BY name
```

Writer: only `migrateClickHouse()` (run by `bun run ch:migrate` and the test helper). No app writes or
reads it. A duplicate row for one name (two concurrent runs) is tolerated; the runner reads
`SELECT name, any(checksum) AS checksum FROM schema_migrations GROUP BY name`.

## Run algorithm

1. Create the history table if missing.
2. List the folder; fail `bad-name` on a non-conforming file.
3. Read history. For every recorded name: file missing → `missing-file`; checksum differs →
   `checksum-mismatch`. Stop before applying anything.
4. For each unrecorded file in order: `command(file text)`; on failure stop with `failed` naming the
   file (not recorded); on success insert its history row.
5. Return `{ applied }`.

## Examples

Valid: `0001_beacons_raw.sql` containing one `CREATE TABLE IF NOT EXISTS beacons_raw (…) ENGINE = …`.
Invalid: `1_init.sql` (bad-name), `0002_two.sql` with `CREATE …; CREATE …;` (fails at ClickHouse,
reported as `failed` with the file), an edited `0001_beacons_raw.sql` after it was applied
(`checksum-mismatch`).
