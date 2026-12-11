# Research: Store clients and readiness (R0.5)

Every decision here resolves a question from [plan.md](plan.md) Technical Context. Items marked
**verify** are checked by a spike task (T005) before code depends on them; the fallback is stated.

## R1. Where the store clients live

- **Decision:** a new package `packages/stores` (`@open-sirius/stores`, Pure: no) holding the Valkey,
  ClickHouse and object-store clients, their reachability checks, the error vocabulary, the object-key
  layout, `openStores()` (builds what an app needs from an environment record), the ClickHouse
  migrator and the two setup commands. Test doubles and temporary-resource helpers go in
  `@open-sirius/stores/testing`. Postgres stays in `packages/db` (R0.3); `stores` imports it and adapts
  `database.ping()` into a check.
- **Rationale:** none of the existing 17 packages fits. `packages/pacing` owns the Valkey key layouts but
  is pure (constitution IV), so it cannot hold a client. `packages/db` is the home of Postgres tables
  (constitution V); adding ClickHouse and S3 to it mixes three stores with unrelated change reasons.
  `packages/obs` owns `/readyz` but must not depend on store drivers, because every hot-path app imports
  it. Constitution V "Anything else: the provider's package, named in the plan" names `packages/stores`
  as the home of the client API and object-key layout.
- **Alternatives considered:** see Design It Twice D1 below.
- **Consequence for shared docs:** ARCHITECTURE.md Repository layout gains one line, and the root
  CLAUDE.md package count goes from 17 to 18 (task T046, proposed in the return value).

## R2. Valkey through `Bun.redis`

- **Decision:** `createValkey({ url, connectTimeoutMs = 2_000 })` returns `{ client, check, close }`,
  where `client` is a `Bun.RedisClient` built with `connectionTimeout: connectTimeoutMs`,
  `autoReconnect: true`, `enableOfflineQueue: false`, `enableAutoPipelining: true`, and the default
  `maxRetries`. `check(signal)` calls `client.connect()` when `client.connected` is false (Bun stops
  reconnecting after `maxRetries` or an idle-timeout close), then `PING` and expects `PONG`. Errors map
  to `StoreError` reasons: connection refused or closed → `unavailable`; `NOAUTH`/`WRONGPASS` → `auth`;
  abort → `timeout`.
- **Rationale:** `enableOfflineQueue: false` makes commands fail at once while disconnected
  (FR-011). Later hot-path callers (R2.2 caps fail open, R2.4 leases fail closed) need a fast failure,
  not a command that waits in a queue past the decision budget. Bun's client is the stack choice
  (ARCHITECTURE.md Stack; CLAUDE.md forbids `ioredis`).
- **Verify (T005):** `new RedisClient()` opens no socket until the first command or `connect()`; the
  `code`/`message` of refused, auth and closed errors on Bun 1.4.x; that `connect()` after the client
  gave up re-establishes it. Fallback if construction connects eagerly: build the client inside the first
  `check` call (still in `start()`, never on import).
- **Alternatives considered:** keeping the offline queue (default) hides outages behind latency;
  wrapping every command in a typed facade adds surface without hiding anything (Bun's API is already
  the interface; key layouts come from `packages/pacing`).
- **Deferred:** Valkey Cluster (R10.6, [capabilities.md open risks](../../docs/capabilities.md#open-risks)).

## R3. ClickHouse over HTTP

- **Decision:** a thin client on `fetch`, no driver dependency.
  `createClickHouse({ url, user, password, database, requestTimeoutMs = 10_000 })` returns
  `{ query<T>(sql, opts), command(sql, opts), check, address }`.
  - Credentials go in the `X-ClickHouse-User` and `X-ClickHouse-Key` headers, never in the URL, so they
    cannot appear in a logged URL.
  - The database goes in the `database` URL parameter; unqualified table names resolve there.
  - Parameters use ClickHouse server-side binding: the SQL contains `{name:Type}` and the request carries
    `param_name=<value>` URL parameters. Values are never interpolated into the SQL text (FR-012).
  - `query` appends `FORMAT JSONEachRow` and parses one object per line. 64-bit integers arrive as
    strings (ClickHouse's default `output_format_json_quote_64bit_integers=1`); callers convert.
  - `command` sends DDL/DML and discards the body.
  - Each call is bounded by `AbortSignal.any([callerSignal, AbortSignal.timeout(timeoutMs)])`.
  - Failure mapping: `fetch` network errors → `unavailable`; abort by the timeout → `timeout`; a non-2xx
    response reads `X-ClickHouse-Exception-Code`: 516 (`AUTHENTICATION_FAILED`) and 192/194/195 (user or
    password problems) → `auth`; 81 (`UNKNOWN_DATABASE`) → `missing`; anything else → `error`, carrying
    the numeric code and the first 500 characters of ClickHouse's message (which never contains the
    password).
  - `check(signal)`: `GET /ping` must return `Ok.`, then `SELECT 1` with credentials and database must
    return `1`, so auth and a missing database are caught (same meaning as R0.1's seed probe).
- **Rationale:** reports (R1.9), billing (R2.5) and pacing (R2.3) read; inserts reach ClickHouse through
  its Kafka engine from `beacons.clean` (ARCHITECTURE.md State and counters), so apps need no bulk
  insert or streaming. One `request()` function is the single place R0.7 adds a span.
- **Verify (T005):** header names and exception-code header on the pinned image; that a multi-statement
  body is rejected (FR-016's one-statement rule); the exact codes for a wrong password and an unknown
  database.
- **Alternatives considered:** `@clickhouse/client` (Node `http`, heavier, not the Bun-first path);
  `@clickhouse/client-web` (fetch-based, official, would also run on Bun). The web client is the fallback
  if R1.9 or R2.5 needs streaming selects or typed inserts; switching changes only the inside of
  `createClickHouse`.

## R4. MinIO through Bun's S3 client

- **Decision:** `createObjectStore({ endpoint, accessKeyId, secretAccessKey, bucket, region = "us-east-1" })`
  returns `{ client, bucket, check, address }`, where `client` is a `Bun.S3Client` built with every
  option passed explicitly (never Bun's implicit `S3_*` environment lookup). `check(signal)` runs
  `client.list({ maxKeys: 1 })`, raced against the signal. Mapping: `S3Error` `NoSuchBucket` → `missing`;
  `InvalidAccessKeyId`, `SignatureDoesNotMatch`, `AccessDenied` → `auth`; network errors → `unavailable`;
  abort → `timeout`; other → `error`.
- **Object-key layout:** one bucket, top-level prefixes with one writer each (FR-019):
  `snapshots/` (`snapshot-builder`), `creatives/` (`campaign-api`), `renditions/` (`media-worker`),
  `logs/` (CDN delivery; `apps/sim` in tests; read by `log-ingest`). `objectKey(prefix, path)` joins
  and rejects an empty path, a leading `/`, `..` segments and backslashes.
- **Rationale:** the bucket is configuration (`S3_BUCKET`), the prefixes are a contract between writers
  and readers, so they are constants in the provider package. Explicit options avoid a half-implicit
  setup: Bun reads `S3_ENDPOINT` and `S3_BUCKET` by itself but not our `S3_ACCESS_KEY`/`S3_SECRET_KEY`.
- **Verify (T005):** that `list` accepts `maxKeys` and fails with `NoSuchBucket` on a missing bucket;
  whether Bun's S3 calls accept an `AbortSignal` (if not, the race leaves the request to finish in the
  background, which is acceptable for a check with a 2 s limit); error `code` values for bad keys.
- **Alternatives considered:** `@aws-sdk/client-s3` in apps (large, Node-oriented, against
  ARCHITECTURE.md's "MinIO through Bun's S3 client"); one bucket per writer (Open decision in spec.md).

## R5. Creating the bucket

- **Decision:** the bucket command signs S3 `HeadBucket` and `CreateBucket` requests with `aws4fetch`
  (SigV4 on `fetch`, MIT, no dependencies), used only by `packages/stores/src/s3/bucket.ts` and the
  testing helper. `HEAD /<bucket>` 200 → exists; 404 → `PUT /<bucket>`; `BucketAlreadyOwnedByYou` →
  success. Apps never import it (checked by T040).
- **Rationale:** Bun's S3 client has no bucket operations (checked in bun-types 1.4.5 docs and
  `s3.d.ts`). A fetch-based signer works against MinIO, AWS and other S3 services alike, so the same
  command can run in CI and deploys, and test helpers can create and drop temporary buckets.
- **Verify (T005):** the current `aws4fetch` release (pin the exact version found, `^1.0.x` expected)
  signs path-style requests that MinIO accepts.
- **Alternatives considered:** `docker compose exec minio mc mb` (works only with local Compose; depends on
  `mc` inside the server image); a one-shot `minio-init` Compose service (adds a `core` service that
  R0.1's probe-coverage check would require a probe for, and pins another image); a hand-written SigV4
  signer (more code to get right than a small, widely used library); `@aws-sdk/client-s3` for one call
  (heavy).

## R6. ClickHouse migrations

- **Decision:** files `infra/clickhouse/migrations/NNNN_snake_name.sql` (four digits, `^\d{4}_[a-z0-9_]+\.sql$`),
  one statement each, applied in name order by `migrateClickHouse(ch, { folder })`. History table
  `schema_migrations` in the target database:
  `CREATE TABLE IF NOT EXISTS schema_migrations (name String, checksum FixedString(64), applied_at DateTime64(3, 'UTC')) ENGINE = MergeTree ORDER BY name`.
  Checksum: SHA-256 hex of the file bytes (`Bun.CryptoHasher`). Before applying anything the migrator
  compares every recorded name with its file: a missing file or changed checksum stops the run (FR-017).
  Each pending file runs through `command`, then one row is inserted for it. The folder starts empty
  with a README stating the rules; R1.9 adds the first tables.
- **Rationale:** ClickHouse has no transactional DDL, so "record after success" plus idempotent DDL
  (`IF NOT EXISTS`) is the safe pattern. One statement per file matches the HTTP interface, which
  rejects multi-statement bodies. Name order with fixed-width numbers is deterministic across branches.
- **Concurrency:** no lock is available; the rule "one runner at a time" is documented and setup/CI run
  it from one place. A second concurrent run would at worst re-run an idempotent statement and insert a
  duplicate history row, which the migrator tolerates (it groups by name).
- **Alternatives considered:** `clickhouse-migrations` npm package (another runtime dependency for ~100
  lines, Node `fs`); Drizzle (no ClickHouse dialect); applying migrations in app start (rejected like
  R0.3: apps would need DDL rights and race each other).
- **Note for R1.9:** Kafka engine tables need the broker address in DDL; R1.9 decides how (ClickHouse
  macros or a named collection in the Compose config).

## R7. Readiness mechanism in `packages/obs`

- **Decision:** `createService()` additionally returns `readiness`, whose `watch(checks, options)`
  starts background checks (first round at once, then every `intervalMs` = 5 000, each check limited
  to `timeoutMs` = 2 000 via an `AbortSignal`, a round never overlaps the previous one) and returns a
  stop function. `/readyz` serialises the cached state; it performs no I/O (FR-002). `checkNow()` runs one
  round and resolves when it finishes (tests and the start step use it). The existing synchronous
  `isReady` option stays and is ANDed in (FR-003). Transitions are logged once (FR-006).
- **Rationale:** see Design It Twice D2.
- **Timing:** a store change is visible within one interval plus one limit: 5 + 2 = 7 s (SC-002).

## R8. App wiring

- **Decision:** each app in FR-010 declares `export const STORES = [...] as const` in `src/app.ts` and a
  `start(options?: { env?: Record<string, string | undefined>; stores?: OpenStores })`. `start()` builds
  stores with `openStores(options.env ?? process.env, STORES)` unless `stores` is passed, calls
  `readiness.watch(stores.checks)`, starts the app's existing loop (if any), and returns an async stop
  that stops both and closes the stores. Apps without a `start()` today (`campaign-api`,
  `reporting-api`, `onboarding`) gain one, and their `src/index.ts` calls it. `ssai-stitcher` registers
  nothing and only loses its marker.
- **Rationale:** keeps "no timers or connections on import" (docs/testing.md) and lets unit tests pass
  fake stores from `@open-sirius/stores/testing`. `STORES` makes FR-010 a checked fact per app.
- **Missing settings:** `openStores` throws `MissingSettingError` naming the variable; `start()` lets it
  propagate so the process exits at start (FR-014).

## R9. Console service list

- **Decision:** `GET /api/services` probes `${serviceUrl(name)}/readyz` for every name in `SERVICES`
  concurrently with `fetch(url, { signal: AbortSignal.timeout(1_000), redirect: "manual" })`. 200 or 503
  with a body that parses as a `ReadinessResponse` → `ready`/`not-ready` with `failingChecks`; anything
  else (network error, timeout, 3xx, other status, invalid body) → `unreachable`. The Overview page uses
  `refetchInterval: 5_000` and shows `status` and `failingChecks`; the mock notice is removed.
- **Rationale:** addresses come only from `packages/config` (FR-022, no SSRF surface); probes of
  `/readyz` are the constitution IV exception to "console calls services only through `packages/api`".
  Total time is bounded by the 1 s limit plus overhead (SC-004).
- **Alternatives considered:** caching probe results in the console (unneeded at one operator's refresh
  rate); probing from the browser (CORS on every service, and the browser would see internal addresses).

## R10. Failure behavior of new dependencies (Principle VI)

| Dependency | Slow | Down | Policy row |
|---|---|---|---|
| Valkey (from any app's check) | Check times out after 2 s → `timeout`, app not ready | Commands fail at once (no offline queue); check `unavailable`; client reconnects; check reconnects a client that gave up | "Valkey: caps" / "Valkey: leases" (unchanged; callers apply them from R2.2/R2.4) |
| ClickHouse | Calls abort at their limit (10 s default, 2 s for checks) → `timeout` | `unavailable`; not ready; migrate command exits non-zero | "ClickHouse" (unchanged) |
| MinIO | Check limit 2 s → `timeout` | `unavailable`; not ready; bucket command exits non-zero | "MinIO / snapshot" (unchanged; `ad-server` not affected) |
| Postgres (R0.3 handle) | `ping(2_000)` → `unavailable` | `unavailable`; not ready | "Postgres" (unchanged) |
| A service probed by the console | 1 s limit → `unreachable` | `unreachable` | New: console row proposed (shows the service unreachable; nothing else changes) |
| npm registry (`aws4fetch` at install) | — | `bun install` fails; nothing at runtime | n/a |

Readiness itself changes no serving behavior; a proposed one-line note in ARCHITECTURE.md Failure policy
says that apps report not ready while a store they list is down and recover by themselves (task T046).

No dependency is called per request on the hot path, so no circuit breaker is required
(constitution VI second bullet). The checks run in the background with explicit time limits.

## R11. Latency budget (Principle I)

No per-request code changes in `ad-server`, `rtb-gateway` or `tracker`; their `/readyz` keeps reading
only memory (their flag), and the request middleware is untouched. No change to the direct-sold, RTB,
beacon or SSAI budgets. Hot-path apps never import `packages/stores` in this entry (checked by T040);
from R2.2 on, `ad-server` will import its Valkey client, and those entries state their budgets.

## R12. Testing strategy

- **Unit (`bun test`, no infrastructure):** readiness state machine with fake checks (pending, pass,
  fail with each reason, hang beyond limit, recovery, transition logging once, no overlap, stop), the
  `/readyz` response shape and latency with a hanging check (SC-003); error classification and
  redaction for each client (fed with synthetic errors and responses); `objectKey`; ClickHouse
  migration file-name and checksum rules on fixture folders using an in-memory fake `command`;
  `openStores` missing-setting errors; console `/api/services` against local `Bun.serve` stubs (ready,
  not ready, slow, HTML, redirect, closed port); every app's `STORES` equals FR-010 and `/readyz`
  lists those checks after `start({ stores: fakeStores(...) })`.
- **Integration (`*.integration.test.ts`, `core` profile):** each client's round trip and check against
  Compose; each check against a closed port and wrong credentials (no secret in output); migrator on a
  temporary ClickHouse database with fixture migrations (apply, re-run, failure, edited file); bucket
  command on a temporary bucket (create, re-run); one app (`billing`) end to end: ready with real stores,
  not ready with ClickHouse pointed at a closed port.
- **Contract:** `readinessCheckContract` in `@open-sirius/stores/testing` (every check resolves on a
  healthy store, rejects with a `StoreError` whose `reason` is a `ReadinessReason`, honours abort),
  run against all four real checks (integration) and the fakes (unit). The console's parsing of
  `ReadinessResponse` is checked against responses produced by `createService` itself (unit).
- **No golden fixtures:** no VAST or OpenRTB change.

## Design It Twice

### D1. Store client package (home: `packages/stores`)

Requirement: callers (ten apps now; R1.3, R1.9, R2.2–R2.5, R4.1, R4.4 later) need a client per store,
a check per store, consistent time limits and redacted, classified errors, without reading the
environment on import. Hidden decisions: driver options, error mapping, credential placement, timeouts.

| Design | Surface | Hidden behavior | Dependencies | Errors | Testability | Verdict |
|---|---|---|---|---|---|---|
| **A. Factory per store + `openStores(env, names)`** returning `{ client, check, close }` per store, Bun clients exposed as-is | Small: 3 factories, 1 composer, 1 error class | Options, mapping, redaction, timeouts | stores → db, obs (types); apps → stores | One `StoreError` with a closed `reason` set | Factories unit-testable with synthetic errors; checks integration-tested | **Chosen** |
| B. One `Stores` facade with lazy getters (`stores.valkey`, `stores.clickhouse`) reading the environment on first access | Smallest call sites | Also hides when env is read and when connections open | Same | Same | Harder: ambient lazy state, env read at surprising times | Rejected: implicit I/O and env reads (principles: explicit dependencies) |
| C. No package: apps build Bun clients inline; `packages/obs` ships `valkeyCheck(client)` etc. | None new | Nothing shared | obs → store drivers, so every hot-path app pulls them in | Each app maps errors its own way | Ten copies to test | Rejected: duplicated policy, obs gains I/O dependencies |
| D. One package per store (`packages/valkey`, `packages/clickhouse`, `packages/objects`) | Three headers, three exports | Same as A | Finer | Error vocabulary duplicated or a fourth package | Same as A | Rejected: three packages for ~300 lines; no independent consumers yet |

### D2. Readiness contract (home: `packages/obs`)

Requirement: `/readyz` must reflect store reachability (FR-003), answer without I/O (FR-002), keep its
current fields and codes (FR-005), and accept in-memory flags from R1.4/R1.7/R3.3. Callers: every app,
the console, future orchestrators.

| Design | Surface | Hidden behavior | Errors | Testability | Verdict |
|---|---|---|---|---|---|
| A. Keep only `isReady(): boolean`; each app runs its own `every()` loop and sets a flag | None new | Nothing; each app re-implements polling, limits, logging | Per app | Ten copies | Rejected: duplicated timing and logging policy |
| **B. Registered async checks run in the background by `readiness.watch()`, cached state served by `/readyz`, plus the existing flag** | `Readiness { watch, checkNow, state }`, two types | Scheduling, limits, no-overlap, transition logs, response shape | `reason` taken from the thrown error, `timeout` on abort, `error` otherwise | Fake checks, `checkNow()`; no timers needed | **Chosen** |
| C. `/readyz` runs async checks on each request | `isReady: () => Promise<boolean>` | Little | Same | Simple | Rejected: a readiness request waits on stores (breaks FR-002 and SC-003), probe storms multiply store load, and a hot-path app's endpoint could block on I/O |
| D. A separate `packages/health` with a supervisor that `createService` consumes | New package | Same as B | Same | Same | Rejected: splits one concern (the `/readyz` route) across two packages with no second consumer |
