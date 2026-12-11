# Data model: Store clients and readiness (R0.5)

Types are drafted in [contracts/](contracts/); this file holds the field rules and state.

## Store check

| Field | Rule |
|---|---|
| `name` | `^[a-z][a-z0-9-]*$`; for store checks one of the `StoreName` values `postgres`, `valkey`, `clickhouse`, `objects` |
| `check` | `ReadinessCheck`: resolves when reachable; rejects with a `StoreError` whose `reason` is a `StoreFailureReason`; stops on abort |
| `timeoutMs` | per check, default 2 000; > 0 and < `intervalMs` |

## Check result (state per check)

| Field | Rule |
|---|---|
| `ok` | boolean |
| `reason` | present iff `ok` is false; one of `pending`, `timeout`, `unavailable`, `auth`, `missing`, `error` |
| `checkedAt` | ISO 8601 UTC of the latest completed run; `null` iff `reason` is `pending` |

State transitions (one log line per arrow, none on self-loops):

```text
pending ──pass──▶ ok
pending ──fail(r)──▶ failed(r)
ok ──fail(r)──▶ failed(r)
failed(r) ──pass──▶ ok
failed(r) ──fail(r')──▶ failed(r')   (logged only when r' ≠ r)
```

A run that exceeds `timeoutMs` is aborted and recorded as `failed(timeout)`. A rejection without a known
`reason` is `failed(error)`.

## Readiness state (per app)

| Field | Rule |
|---|---|
| `service` | the name passed to `createService` |
| `ready` | `isReady()` AND every check result `ok`; `true` when no checks and no flag |
| `checks` | map name → check result; empty when nothing is watched |
| `intervalMs` | default 5 000; > `timeoutMs` |

## Readiness response

Exactly the readiness state serialised ([contracts/readiness.md](contracts/readiness.md)). Never carries
addresses, user names, passwords or raw error text. HTTP 200 iff `ready`.

## Store settings (environment, read only by `openStores` and the two commands)

| Setting | Store | Required | Default | Notes |
|---|---|---|---|---|
| `DATABASE_URL` | postgres | yes | — | R0.3's variable; `createDatabase({ url })` |
| `VALKEY_URL` | valkey | yes | — | `redis://localhost:6379` in `.env.example` |
| `CLICKHOUSE_URL` | clickhouse | yes | — | no credentials inside; rejected if it has a user-info part |
| `CLICKHOUSE_USER` | clickhouse | yes | — | |
| `CLICKHOUSE_PASSWORD` | clickhouse | yes | — | may be empty string only if set explicitly; never logged |
| `CLICKHOUSE_DATABASE` | clickhouse | no | `sirius` | new; the Compose service creates `sirius` |
| `S3_ENDPOINT` | objects | yes | — | |
| `S3_ACCESS_KEY` | objects | yes | — | |
| `S3_SECRET_KEY` | objects | yes | — | never logged |
| `S3_BUCKET` | objects | no | `sirius` | uncommented in `.env.example` |
| `S3_REGION` | objects | no | `us-east-1` | new; MinIO ignores it |

Missing or empty required setting → `MissingSettingError` with `setting` = the variable name.

## App store matrix (`STORES` per app, spec FR-010)

| App | `STORES` |
|---|---|
| `campaign-api` | `["postgres", "objects"]` |
| `snapshot-builder` | `["postgres", "objects", "valkey"]` |
| `pacing-controller` | `["valkey", "clickhouse", "postgres"]` |
| `billing` | `["postgres", "clickhouse"]` |
| `media-worker` | `["postgres", "objects"]` |
| `onboarding` | `["postgres"]` |
| `reporting-api` | `["clickhouse"]` |
| `stream-workers` | `["valkey"]` |
| `log-ingest` | `["objects"]` |
| `ssai-stitcher` | none (no `STORES`, no `start()` change) |

Not in scope: `ad-server` (R1.4), `rtb-gateway` (R3.3), `tracker` (R1.7), `console` (no stores until
R0.8), `sim` (test tooling).

## Store error

| Field | Rule |
|---|---|
| `store` | `StoreName` |
| `reason` | `timeout`, `unavailable`, `auth`, `missing`, `error` |
| `address` | redacted: no password, secret key or token; user name allowed |
| `code` | optional; ClickHouse `X-ClickHouse-Exception-Code` or S3 error code |
| `message` | names store and address; never a secret (checked against configured secrets in tests) |

## Object-key prefix

| Prefix | Writer | Readers |
|---|---|---|
| `snapshots/` | `snapshot-builder` (R1.3) | `ad-server` (R1.4), `rtb-gateway` (R3.3) |
| `creatives/` | `campaign-api` (R4.1) | `media-worker` (R4.1) |
| `renditions/` | `media-worker` (R4.1) | `ssai-stitcher` (R4.2), players via URLs |
| `logs/` | CDN log delivery outside the platform; `apps/sim` in tests | `log-ingest` (R4.4) |

Keys are `prefix + path`; `path` is non-empty, has no leading `/`, no `..` segment and no `\`.

## ClickHouse migration

| Field | Rule |
|---|---|
| `name` | file name matching `^\d{4}_[a-z0-9_]+\.sql$`; unique; order = name order |
| `body` | one statement; idempotent form; unqualified table names |
| `checksum` | SHA-256 hex (64 chars) of the file bytes |

## ClickHouse migration history

`schema_migrations(name String, checksum FixedString(64), applied_at DateTime64(3, 'UTC'))`, MergeTree,
ordered by `name`, in the target database. Written only by `migrateClickHouse()` (the `ch:migrate`
command and test helper); no app writes or reads it. New ARCHITECTURE.md State and counters row (task).

## Object-store bucket

One bucket named by `S3_BUCKET`. Created only by `ensureBucket()` (the `s3:setup` command and test
helper); apps never create buckets. Its contents follow the prefix table above, each prefix with one
writer (State and counters rows already exist for snapshots, creative sources and rendition files).

## Service status (console)

| Field | Rule |
|---|---|
| `name` | `ServiceName`; every entry of `SERVICES`, in order |
| `url` | `serviceUrl(name)` |
| `status` | `ready` \| `not-ready` \| `unreachable` |
| `failingChecks` | names with `ok: false`, only when `not-ready`; else `[]` |
| `probedAt` | ISO 8601 UTC |
