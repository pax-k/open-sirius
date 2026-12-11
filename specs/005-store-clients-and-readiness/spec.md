# Feature Specification: Store clients and readiness

**Feature Branch**: `005-store-clients-and-readiness`

**Created**: 2026-12-11

**Status**: Draft

**Input**: User description: "R0.5: Store clients and readiness. Each app talks to its real stores and reports ready only when it can. In: `Bun.redis` for Valkey, ClickHouse over HTTP with migrations in `infra/clickhouse/`, MinIO through Bun's S3 client, real `/readyz` checks per app, the console's live service list (replaces the `/api/services` mock). Deferred: Valkey Cluster (R10.6)"

## Context

Every app answers `GET /readyz` through the shared bootstrap in `packages/obs`, and today ten of them
always say "ready" (`MOCK(R0.5)` in `campaign-api`, `pacing-controller`, `stream-workers`,
`log-ingest`, `reporting-api`, `ssai-stitcher`, `media-worker`, `snapshot-builder`, `billing` and
`onboarding`). The console's Overview page lists every service with a hard-coded status
(`MOCK(R0.5)` in `apps/console/src/app.ts`). No code connects to Valkey, ClickHouse or MinIO yet;
Postgres has one shared handle from R0.3 ([specs/003-postgres-foundation](../003-postgres-foundation/)).

This entry gives the platform one way to reach each of the other three stores, one way to create
ClickHouse tables and the object-storage bucket, readiness that reflects whether each app can reach
the stores it reads and writes ([ARCHITECTURE.md: Apps](../../ARCHITECTURE.md#apps)), and a console
page that shows the live result. It changes no ad-serving, beacon or reporting behavior.

Three apps are outside this entry's readiness scope because a later entry owns their readiness:
`tracker` (R1.7, Kafka producer connected), `ad-server` (R1.4, first snapshot loaded) and
`rtb-gateway` (R3.3, deals and floors loaded). Their markers name those entries and stay.

The people served: the operator who looks at the console to see what is up; whoever deploys the
apps and needs a readiness signal they can trust; and the contributors and coding agents who build
R1.3, R1.9, R2.2–R2.5, R4.1 and R4.4 on these clients.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Apps report ready only when they can reach their stores (Priority: P1)

An operator starts the local stack and the apps. Each app's readiness endpoint says "ready" only once
every store that app reads or writes answers, and says "not ready" (naming which store failed and why,
without addresses or credentials) within seconds of one of them going away. When the store comes back,
the app becomes ready again by itself.

**Why this priority**: This is the entry's intent ("reports ready only when it can"). Everything that
decides whether to send work to an app, from the console to a future orchestrator, relies on it.

**Independent Test**: With the `core` profile up, start `billing`; its readiness is "ready". Stop
ClickHouse; within the stated time it reports "not ready" with the ClickHouse check failing and the
Postgres check passing. Start ClickHouse again; it reports "ready" again without a restart.

**Acceptance Scenarios**:

1. **Given** all `core` services are up, **When** an app in scope has completed its first round of
   checks, **Then** its readiness endpoint answers "ready" with one passing entry per store it uses
   (table in FR-010).
2. **Given** an app has just started, **When** its first round of checks has not finished, **Then** it
   answers "not ready", never "ready".
3. **Given** an app is ready, **When** one of its stores stops answering, **Then** within 7 s the app
   answers "not ready", the failing check names its store and a reason (timeout, connection refused,
   authentication failed, missing bucket or database, other error), and the other checks still show their
   own results.
4. **Given** an app is not ready because a store was down, **When** the store recovers, **Then** within
   7 s the app answers "ready" again, without a restart.
5. **Given** an app uses no store (`ssai-stitcher`), **When** it is running, **Then** it answers
   "ready" and lists no store checks.
6. **Given** a store check hangs, **When** a readiness request arrives, **Then** the endpoint still
   answers at once from the last completed result; a readiness request never waits on a store.
7. **Given** an app's store address or credentials are missing from the environment, **When** the app
   starts, **Then** it stops at once with a message naming the missing setting, instead of running and
   reporting "not ready" forever.

---

### User Story 2 - One way to reach Valkey, ClickHouse and MinIO (Priority: P1)

A contributor building R1.3 (snapshots in MinIO and the Valkey pointer), R1.9 (ClickHouse reports) or
R2.2 (Valkey counters) opens a client for the store from its configured address and gets bounded,
clearly named failures when the store is down or slow, instead of hangs or messages that leak
passwords.

**Why this priority**: Readiness (US1) needs these clients, and five later entries build on them. Without
one shared way each entry would invent its own timeouts, error shapes and credential handling.

**Independent Test**: Against the `core` profile, each client performs a basic round trip (Valkey: set
and get a key; ClickHouse: run a parameterised query and read typed rows; MinIO: write, read and delete
an object) and its reachability check passes. Pointed at a closed port, each fails within its time limit
with an error that names the store and its address without credentials.

**Acceptance Scenarios**:

1. **Given** Valkey is up, **When** a contributor opens the Valkey client and sets, reads and deletes a
   key, **Then** each call succeeds, and the reachability check passes in under 1 s.
2. **Given** Valkey is down, **When** a command is sent, **Then** it fails within the client's time limit
   instead of waiting in a queue for the connection to return.
3. **Given** ClickHouse is up, **When** a contributor runs a query with parameters, **Then** the values
   are sent separately from the query text (never pasted into it) and the rows come back as objects.
4. **Given** ClickHouse rejects a query (syntax error, unknown table), **When** the query fails,
   **Then** the error carries ClickHouse's error code and message and is distinguishable from "ClickHouse
   unavailable".
5. **Given** the object store is up and the bucket exists, **When** a contributor writes, reads, lists
   and deletes an object under a prefix, **Then** each operation succeeds.
6. **Given** the bucket does not exist, **When** the object-store reachability check runs, **Then** it
   fails with reason "missing bucket" (not "unavailable"), so setup mistakes are told apart from outages.
7. **Given** any client is pointed at a wrong address or wrong credentials, **When** it fails, **Then**
   no password, secret key or access token appears in the error, the logs or the test output.

---

### User Story 3 - ClickHouse tables and the bucket come from versioned setup (Priority: P2)

An operator or CI job prepares a fresh stack with two commands: one applies every pending ClickHouse
migration from `infra/clickhouse/`, the other creates the object-storage bucket. Both are safe to run
again. R1.9 will add the first event tables as migration files; this entry delivers the mechanism.

**Why this priority**: The constitution makes `infra/clickhouse/` migrations the home of ClickHouse
tables, and nothing creates buckets or tables today. It comes after US1–US2 because no table exists to
migrate until R1.9.

**Independent Test**: On a fresh ClickHouse database, run the migrate command against a folder with two
test migrations: both apply and are recorded. Run it again: nothing is applied. Run the bucket command
twice: the bucket exists after the first run, and the second reports it already exists and succeeds.

**Acceptance Scenarios**:

1. **Given** a ClickHouse database with no history, **When** the migrate command runs, **Then** it
   applies every migration file in name order, records each one after it succeeds, and reports how many
   it applied.
2. **Given** every migration is applied, **When** the command runs again, **Then** it applies nothing and
   succeeds.
3. **Given** a migration fails part-way, **When** the command stops, **Then** the failed migration is not
   recorded, earlier ones stay recorded, the command exits non-zero naming the file, and a later run
   retries from the failed file.
4. **Given** an applied migration file was edited afterwards, **When** the command runs, **Then** it
   stops before applying anything and names the edited file.
5. **Given** the bucket is missing, **When** the bucket command runs, **Then** the bucket exists
   afterwards; **When** it runs again, **Then** it succeeds without change.
6. **Given** ClickHouse or the object store is down, **When** either command runs, **Then** it exits
   non-zero within its time limit with the store's redacted address.

---

### User Story 4 - The console shows which services are up (Priority: P2)

An operator opens the console's Overview page and sees, for every service, whether it is ready, not
ready (and which of its stores failed) or unreachable, as observed a moment ago, instead of a hard-coded
"unknown".

**Why this priority**: It is the visible proof of US1 and replaces the console's last R0.5 mock, but the
platform works without it.

**Independent Test**: Start the console and two apps, one healthy and one with a stopped store. The
Overview page shows the first as ready, the second as not ready with the failing store, and every other
service as unreachable, within 2 s of loading.

**Acceptance Scenarios**:

1. **Given** a service answers its readiness endpoint with "ready", **When** the operator opens the
   Overview page, **Then** that service shows "ready".
2. **Given** a service answers "not ready", **Then** it shows "not ready" and the names of its failing
   checks.
3. **Given** a service is not running, does not answer within 1 s, or answers with something that is not
   a readiness response, **Then** it shows "unreachable", and the other services' results are not delayed
   beyond that limit.
4. **Given** the page is open, **When** the operator reloads it or waits for the next refresh, **Then**
   the statuses are re-checked (no result older than the refresh interval is shown as current).

---

### Edge Cases

- **Valkey down** (failure policy rows "Valkey: caps" and "Valkey: leases"): apps that list Valkey in
  FR-010 report "not ready"; commands fail fast instead of queuing while disconnected, so later hot-path
  callers (R2.2, R2.4) can fail open or closed as the policy says. The client reconnects by itself, and a
  readiness check re-establishes a connection the client gave up on.
- **ClickHouse down** (row "ClickHouse"): `pacing-controller`, `billing` and `reporting-api` report
  "not ready"; queries fail with "ClickHouse unavailable" within their time limit; nothing is lost because
  Kafka keeps the events (unchanged policy).
- **MinIO down** (row "MinIO / snapshot"): `campaign-api`, `snapshot-builder`, `media-worker` and
  `log-ingest` report "not ready". The hot path is unaffected: `ad-server`'s readiness is R1.4's and it
  keeps serving the last loaded snapshot.
- **Postgres down** (row "Postgres"): apps that list Postgres report "not ready", using R0.3's
  reachability check.
- **A store slow rather than down**: a check that exceeds its time limit counts as failed with reason
  "timeout". The endpoint keeps answering from cached results; a slow store never makes readiness
  requests slow.
- **A store flapping**: readiness follows the latest completed check; each change between ready and not
  ready is logged once, not on every check.
- **Wrong credentials**: reported as reason "authentication failed", not "unavailable"; no secret in any
  message.
- **Bucket or ClickHouse database missing**: reported as "missing bucket" or "missing database" so
  that a skipped setup step is visible as such.
- **A console probe target that hangs or returns HTML** (a different program on the port): shown as
  "unreachable" after at most 1 s; the console never follows redirects to other hosts.
- **The console itself has no stores in this entry**: its own readiness stays "ready"; R0.8 adds its
  Postgres check when it adds the auth handler.
- **Hot-path apps** (`ad-server`, `rtb-gateway`, `tracker`): their readiness is unchanged here; the
  shared endpoint they use only reads in-memory state, so no store call is ever made on their request
  path.
- **Kafka**: no app in scope holds a Kafka client yet; the Kafka producer's and consumer's own
  "is ready" flags (R0.2) plug into the same readiness mechanism when R1.7, R1.8, R3.3 and R4.4 create
  them.
- **Two migrate runs at the same time**: not guarded in ClickHouse (it has no transactions or locks for
  this); setup and CI run migrations from one place, documented as a rule. Migrations use
  "create if not exists" forms so a repeated statement does no harm.
- **A migration file with more than one statement**: rejected by ClickHouse's HTTP interface; the rule is
  one statement per file, and the command reports the file.
- **Integration tests in parallel**: each test uses its own ClickHouse database, its own Valkey key
  prefix and its own object-key prefix, and removes them afterwards.

## Requirements *(mandatory)*

### Functional Requirements

**Readiness (shared)**

- **FR-001**: The shared service bootstrap MUST let an app register named store checks. Checks MUST run
  in the background, first as soon as they are started and then at a fixed interval (default 5 s), each
  with its own time limit (default 2 s), never overlapping themselves.
- **FR-002**: The readiness endpoint MUST answer from the last completed results without performing any
  I/O, so its cost does not depend on any store.
- **FR-003**: An app MUST report "ready" only when every registered check's latest result passed and its
  in-memory readiness flag (the existing option, used by R1.4, R1.7 and R3.3) is true. Before a check's
  first result it counts as failed ("pending").
- **FR-004**: An app with no registered checks and no readiness flag MUST report "ready".
- **FR-005**: The readiness response MUST keep its current fields (`service`, `ready`) and status codes
  (200 ready, 503 not ready) and add one entry per check with whether it passed, a reason code when it
  failed, and when it last completed. It MUST NOT include store addresses, credentials or raw error
  text.
- **FR-006**: Each change of a check between passing and failing MUST be logged once, with the check
  name and the redacted error; repeated results MUST NOT be logged.
- **FR-007**: Starting the checks MUST NOT happen on import; it happens in the app's start step, and the
  returned stop step MUST stop the checks and close every store client the app opened.

**Store clients**

- **FR-008**: One shared library MUST provide clients for Valkey (Bun's built-in Redis client),
  ClickHouse (its HTTP interface) and the object store (Bun's built-in S3 client against MinIO), each
  built from explicit settings, opening no connection until first use, reading no environment itself,
  and exposing a reachability check with a time limit. Postgres continues to come from `packages/db`
  (R0.3); the library adapts its reachability check to the same shape.
- **FR-009**: Every client failure MUST be classified as one of: unavailable (refused, reset, timed out),
  authentication failed, missing (bucket or database), or a store error (for example a ClickHouse query
  error, carrying the store's own error code). Errors MUST name the store and its address with the
  password, secret key and any token removed.
- **FR-010**: Each app in scope MUST register exactly these checks, from the stores it reads or writes
  in [ARCHITECTURE.md: Apps](../../ARCHITECTURE.md#apps):

  | App | Checks |
  |---|---|
  | `campaign-api` | Postgres, object store |
  | `snapshot-builder` | Postgres, object store, Valkey |
  | `pacing-controller` | Valkey, ClickHouse, Postgres |
  | `billing` | Postgres, ClickHouse |
  | `media-worker` | Postgres, object store |
  | `onboarding` | Postgres |
  | `reporting-api` | ClickHouse |
  | `stream-workers` | Valkey |
  | `log-ingest` | object store |
  | `ssai-stitcher` | none |

- **FR-011**: The Valkey client MUST fail commands at once while disconnected instead of queuing them,
  MUST reconnect by itself, and its check MUST reconnect a client that has given up.
- **FR-012**: ClickHouse queries MUST send values as query parameters separate from the SQL text, MUST
  return rows as objects, and MUST have a per-call time limit (default 10 s) that the caller can shorten.
- **FR-013**: The object-store client MUST use one bucket whose name comes from configuration (default
  `sirius`) and the fixed top-level prefixes in FR-019; its check MUST tell a missing bucket from an
  unreachable store.
- **FR-014**: An app MUST read each store's address and credentials from the environment only in its
  start step, and MUST stop with a message naming the missing setting if one it needs is absent.
- **FR-015**: Test doubles for the checks and clients (for example a check that passes, fails or hangs
  on demand) MUST live in the library's `testing` export and MUST NOT be imported by production code.

**Setup commands**

- **FR-016**: A ClickHouse migrate command MUST apply every pending `.sql` file from
  `infra/clickhouse/migrations/` in file-name order, one statement per file, recording each in a
  migration history table in the target database after it succeeds, and report how many it applied.
- **FR-017**: The migrate command MUST stop before applying anything when an applied file's checksum
  no longer matches its recorded checksum, naming the file, and MUST stop at the first failing file,
  naming it, leaving that file unrecorded.
- **FR-018**: A bucket command MUST create the configured bucket if it is missing and succeed without
  change if it exists.
- **FR-019**: The object-key layout MUST be fixed in the library as top-level prefixes, each with one
  writer: `snapshots/` (`snapshot-builder`), `creatives/` (`campaign-api`), `renditions/`
  (`media-worker`), `logs/` (CDN log delivery, read by `log-ingest`; `apps/sim` writes it in tests).
- **FR-020**: Both commands MUST exit non-zero within their time limits when their store is down, with
  the redacted address, and MUST be run explicitly (setup, CI, deploy); apps never migrate or create
  buckets on start.

**Console**

- **FR-021**: The console's service list MUST probe every service's readiness endpoint concurrently,
  each with a 1 s limit, and report per service: `ready`, `not-ready` (with the failing check names) or
  `unreachable`, plus the time of the probe.
- **FR-022**: The console MUST probe only the service addresses from its own configuration, never an
  address taken from a request, and MUST NOT follow redirects.
- **FR-023**: The Overview page MUST show the status and failing checks per service, re-query at least
  every 10 s while open, and drop its "mock" notice.

**Bookkeeping**

- **FR-024**: Every `MOCK(R0.5` marker MUST be removed. The combined markers become
  `MOCK(R1.3)` (`snapshot-builder`: outbox poller running) and `MOCK(R4.1)` (`media-worker`: ffmpeg
  installed), keeping only the part this entry does not do.
- **FR-025**: The affected app READMEs and agent notes, the package headers, docs/development.md
  (environment, setup steps), docs/testing.md and ARCHITECTURE.md (repository layout, State and counters,
  failure policy note) MUST describe the result.

### Key Entities

- **Store check**: a named reachability test of one store (Postgres, Valkey, ClickHouse, object store)
  with a time limit; its result is passed, or failed with a reason.
- **Readiness state**: per app, the latest result of each check plus the in-memory flag; ready only when
  all pass.
- **Readiness response**: what the readiness endpoint returns: service, ready, and one entry per check.
- **Service status**: what the console reports per service: ready, not ready (with failing checks) or
  unreachable, and when it was probed.
- **ClickHouse migration**: a numbered `.sql` file with one statement; applied once, recorded with its
  checksum.
- **Object-key prefix**: a top-level folder in the bucket with one writing app.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: With the `core` profile up, every app in FR-010 reports ready within 5 s of starting.
- **SC-002**: Stopping any one `core` store makes exactly the apps that list it in FR-010 report not
  ready within 7 s, and restarting it makes them ready again within 7 s, without restarting any app.
- **SC-003**: A readiness request answers in under 50 ms at p99 on a developer machine while a store
  check is hanging.
- **SC-004**: The console's service list answers within 1.5 s with all services stopped, and within
  1.5 s with all running.
- **SC-005**: Each client's reachability check succeeds in under 1 s against the local stack and fails
  within its limit (2 s) against a closed port; no password or secret key appears in any error, log or
  test output (checked by tests that search output for the configured secrets).
- **SC-006**: From an empty ClickHouse database and no bucket, the two setup commands finish in under
  10 s, and running them again applies and creates nothing.
- **SC-007**: `grep -rn "MOCK(R0.5" apps packages` finds nothing; `bun run typecheck`, `bun test`,
  `bun run test:integration` and `bun run roadmap:graph --check` pass.

## Assumptions

- **Technology named by the entry.** This is an infrastructure entry, so the spec names what the
  roadmap row and ARCHITECTURE.md name: `Bun.redis` for Valkey, ClickHouse's HTTP interface, Bun's S3
  client for MinIO, `infra/clickhouse/` for migrations.
- **Which stores each app checks.** FR-010 follows ARCHITECTURE.md Apps (Reads and Writes columns) and
  the existing marker texts, even where the app's business logic still uses mocks (for example
  `campaign-api` stays on its in-memory store until R1.1). Readiness says "this app could do its job";
  it does not wait for features that later entries add.
- **Kafka is not checked here.** `stream-workers` (R1.8) and `log-ingest` (R4.4) get their Kafka
  clients in those entries, which add `isReady()` of the R0.2 producer or consumer
  ([events-bus contract](../002-kafka-client-under-bun/contracts/events-bus.md)) as the in-memory flag.
  Creating a Kafka client only to probe the broker is not done.
- **Auth sessions are R0.8's.** `reporting-api`, `onboarding` and the console read Postgres sessions
  from R0.8; whichever of R0.5 and R0.8 lands second adds the Postgres check for `reporting-api` and the
  console (`onboarding` already checks Postgres here).
- **Not ready does not stop work.** Background loops keep running when a store is down and follow the
  failure policy; readiness only reports. Restarting a stuck process is liveness (`/healthz`), which this
  entry does not change.
- **No hysteresis.** One failed check flips an app to not ready; orchestrators apply their own failure
  thresholds.
- **Check interval and limits.** 5 s interval and 2 s limit per check, so a change shows within 7 s; 1 s
  per console probe. These are defaults that the app can override.
- **Response detail.** The readiness response carries reason codes only; full redacted errors go to logs.
  Store addresses stay out of a response that public-facing apps also serve.
- **Bucket and layout.** One bucket (`S3_BUCKET`, default `sirius`) with fixed prefixes; `.env.example`
  and docs/development.md leave this decision to R0.5. The existing variable names `S3_ENDPOINT`,
  `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `VALKEY_URL`, `CLICKHOUSE_URL`, `CLICKHOUSE_USER` and
  `CLICKHOUSE_PASSWORD` are kept; this entry adds `S3_BUCKET` (uncommented), `S3_REGION` (default
  `us-east-1`) and `CLICKHOUSE_DATABASE` (default `sirius`, the database the Compose service creates).
  Settings are always passed to Bun's clients explicitly, never picked up implicitly.
- **No ClickHouse tables yet.** The migrations folder starts empty; R1.9 adds the raw tables and rollups.
  Tests use their own fixture migrations.
- **One migrate runner at a time.** ClickHouse has no transactional DDL or advisory locks; the command is
  run from one place (setup script, CI, deploy) and migrations use idempotent forms.
- **Setup is explicit.** Like R0.3's `db:migrate`, the ClickHouse migrate and bucket commands are run by
  the operator or CI, never by apps on start.
- **Valkey single node.** Valkey Cluster is deferred to R10.6; key prefixes in tests avoid cross-test
  interference on the one node.
- **No per-request code.** No hot-path request handler changes; the shared readiness endpoint reads
  memory only. No latency budget changes.
- **No observability spans yet.** R0.7 adds internal spans for store calls; the clients here log through
  the caller's logger only for readiness transitions.

## Open decisions for owner

| Question | Default taken | What changes if decided otherwise |
|---|---|---|
| One bucket with one prefix per writer, or one bucket per writer? | One bucket `sirius` with prefixes `snapshots/`, `creatives/`, `renditions/`, `logs/` | Per-writer buckets allow per-app credentials that enforce one writer at the storage layer; the bucket command creates four buckets and the layout constants become bucket names |
| Should an app stay "ready" when a store whose failure the policy tolerates is down (for example `pacing-controller` with ClickHouse down keeps its last throttles)? | No: every store in FR-010 is required for "ready" | Checks gain a "degraded" kind that is reported but does not flip readiness; the response gains a third state |
| Should the readiness response include store addresses or error text for operators? | No: reason codes only; details in logs | Responses of control-plane apps could include redacted addresses; public-facing apps would need a separate rule |
| How are buckets created outside local Compose (staging, production)? | The same bucket command, run by the deploy | Infrastructure-as-code creates them and the command becomes local-only |
