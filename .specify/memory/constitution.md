# open-sirius Constitution

These are the rules `/speckit-plan` and `/speckit-analyze` check every feature against.
- **Design rules** restate decisions in [ARCHITECTURE.md](../../ARCHITECTURE.md) and ADRs
  [0001](../../docs/adr/0001-bun-monorepo-with-pure-core.md)–[0007](../../docs/adr/0007-bun-hono-react-tanstack.md)
  and [0009](../../docs/adr/0009-billing-from-deduplicated-events.md).
- **Process rules** come from [ADR 0008](../../docs/adr/0008-spec-driven-development.md): what a
  plan must state (I, VI), the contract workflow (V), Principle VII, and the Development Workflow.

The linked docs keep the reasoning.

## Definitions

- **Hot path:** `ad-server`, `rtb-gateway` and `tracker`. `ssai-stitcher` is a client of the hot
  path, not part of it, with its own budget (Principle I).
- **Per request:** code that runs while a hot-path app serves one ad request or one beacon.
- **State:** durable or shared data outside one process's memory (Postgres, Valkey, MinIO,
  ClickHouse, Kafka). Per-instance memory (dedupe windows, circuit breakers, rotation counters,
  caches) is not state for Principle III.
- **Contract:** an interface one component provides and another consumes: an HTTP API, a Kafka
  topic, a Valkey key layout, a file or table format, a token.

## Core Principles

### I. Hot Path Stays Hot

- Per request, the hot path MUST NOT call Postgres, ClickHouse or an LLM. It reads only in-memory
  state and Valkey, calls only `rtb-gateway` and DSPs, and writes only to Valkey (lease grants)
  and Kafka. Snapshots, reference data and config load at startup or in the background, never
  during a request. Telemetry is buffered and exported in the background through `packages/obs`,
  never awaited on a request.
- LLMs are used only in control-plane services (today `onboarding`), as propose-then-verify: a
  model proposes, deterministic validators and a person decide. `stream-workers` and `log-ingest`
  MUST NOT call an LLM either ([ADR 0005](../../docs/adr/0005-genai-in-control-plane-only.md)).
- A feature that changes per-request code, or `ssai-stitcher`'s break handling, MUST state in its
  plan's Technical Context the budget it works within ("no change to the direct-sold budget" is a
  valid statement). Budgets are in ARCHITECTURE.md
  [Latency budgets](../../ARCHITECTURE.md#latency-budgets): direct-sold decision p99 < 15 ms; RTB
  within one deadline from OpenRTB `tmax` (default 250 ms); beacon p99 < 30 ms including the Kafka
  ack; SSAI decisions within the break's lead time.
- Synchronous calls on the request path (`ssai-stitcher` → `ad-server`, `ad-server` →
  `rtb-gateway`) MUST pass the remaining time as `x-deadline-ms` and use
  `min(own timeout, remaining − safety margin)`. DSPs receive the deadline as OpenRTB `tmax`.

Rationale: listeners hear a gap when a decision is late; the hot path is the product.

### II. Impressions Are the Source of Truth

- Spend, frequency caps, billing, `burl` notices and impression counts MUST come from clean
  impressions, never from decisions or auction wins
  ([ADR 0003](../../docs/adr/0003-count-at-impression-with-budget-leases.md)). Drawing down a
  budget lease at decision time is a reservation, not spend. Auction analytics from the sampled
  `auctions` topic are allowed but never feed spend or billing. Data imported through onboarding
  never feeds spend, caps or billing.
- Beacon events (`beacons.*`) carry an `event_id` and are keyed by it. Client and SSAI beacons
  carry a token signed by `ad-server` with an issue time and a maximum age; `log-ingest` event IDs
  follow the R4.4 ADR. `auctions` is keyed by `request_id`, DLQ topics keep the original key, and
  no topic is keyed by line item ([ADR 0006](../../docs/adr/0006-event-keying-and-dedupe.md)).
- Billing MUST read only clean events deduplicated by `(event_id, beacon_type)` for a closed day
  ([ADR 0009](../../docs/adr/0009-billing-from-deduplicated-events.md)), and the ledger is
  append-only.
- Any mechanism that enforces a budget MUST state its overspend bound and the alert that fires
  when it is exceeded. Until budget leases exist (R2.4), paid budgets are not enforced, and
  features before then say so.

Rationale: many fetched ads never play; counting anything else bills advertisers for silence.

### III. One Writer per Piece of State

- Each piece of state MUST have exactly one writing service, as listed in ARCHITECTURE.md
  [State and counters](../../ARCHITECTURE.md#state-and-counters). For queues (the outbox, the job
  table) each row type has one producer, and consumers update only a row's processing fields
  (status, attempts, lock and visibility timeout, result). For Kafka topics, each message type has
  one producer, and the ARCHITECTURE.md [Kafka topics](../../ARCHITECTURE.md#kafka-topics) table is
  the authoritative list: `beacons.raw` takes client and SSAI beacons from `tracker` and podcast
  impressions from `log-ingest`, and each `dlq.<topic>` is written by that topic's consumer. A
  feature that adds state, a topic or a producer MUST add a row to the matching table.
- Campaign and demand configuration (line items, creatives, renditions, deals, floors) reaches the
  hot path only through the Postgres outbox → `snapshot-builder` → MinIO snapshot + Valkey pointer
  ([ADR 0002](../../docs/adr/0002-snapshots-in-object-storage.md),
  [ADR 0004](../../docs/adr/0004-postgres-outbox-and-job-table.md)). Delivery state reaches it only
  through the Valkey keys in that table (`pace:{li}`, `spend:{li}`, `fc:…`, `lease:{li}`).
  Reference data (geo-IP, user-agent rules, consent vendor lists) and service config and secrets
  (DSP endpoints, signing keys, trusted callers) come from files, env or MinIO.

Rationale: two writers to one counter is how budgets drift and nobody can say why.

### IV. Pure Core, Thin Apps

- Ad logic (`decisioning`, `pacing`, `identity`) lives in pure packages with no I/O and no
  side-effecting imports. Apps wire I/O around them
  ([ADR 0001](../../docs/adr/0001-bun-monorepo-with-pure-core.md)).
- Apps import packages; packages MUST NOT import apps; apps MUST NOT import other apps. The
  console calls control-plane services through the typed Hono RPC clients in `packages/api`
  (health probes of `/healthz` and `/readyz` excepted).
- Pure-package behavior MUST be covered by unit tests. Purity applies to a package's `src`: its
  `*.integration.test.ts` files may use Compose services (for example the Valkey contract tests
  of the key layouts and Lua scripts in `packages/pacing`). A change to the VAST or OpenRTB output of
  `packages/vast` or `packages/openrtb` MUST add or update golden fixtures in `packages/testkit`
  and pass against them.

Rationale: pure logic is testable in milliseconds and portable to Go, Rust or Java unchanged if
Bun hits its limits.

### V. Contracts Before Code

- A contract MUST be agreed in the plan of the first feature that provides or consumes it, before
  either side is implemented.
- Each contract has one authoritative home:

  | Contract | Home |
  |---|---|
  | Event payloads, canonical model, hot-path request parameters (ad request, beacon URL) | `packages/schema` (Zod) |
  | Signed tracking token; Kafka topic names, keys and DLQ rules | `packages/events` |
  | Valkey key layouts and Lua scripts | `packages/pacing` |
  | Control-plane HTTP APIs | `packages/api` |
  | VAST and OpenRTB wire formats | `packages/vast`, `packages/openrtb`, per [standards.md](../../docs/domain/standards.md) |
  | Snapshot index format | `packages/decisioning` |
  | Postgres tables, outbox and job payloads | `packages/db` |
  | ClickHouse tables | `infra/clickhouse/` migrations |
  | Anything else | The provider's package, named in the plan |

- A plan MAY draft a new or changed contract in its `contracts/` folder. Its tasks MUST move the
  agreed version to its home, after which code imports it from there.
- Every contract has a contract test in its home package that both sides run. A side built in a
  later feature adds its test in that feature. When the consumer is outside the repo (players,
  real DSPs, buyers), golden fixtures in `packages/testkit` and the mock DSPs in `apps/sim` stand
  in for it.

Rationale: 15 services stay independent only if the seams between them are explicit.

### VI. Stated Failure Behavior

- A feature that adds or changes a dependency MUST state, in its spec's edge cases or its plan,
  what happens when that dependency is slow or down. It follows the ARCHITECTURE.md
  [failure policy](../../ARCHITECTURE.md#failure-policy) where a row exists (caps fail open, leases
  fail closed for paid line items, a stale snapshot keeps serving, `tracker` returns 503 when Kafka
  is down) and adds a row where none does.
- Every dependency called per request gets a timeout and a circuit breaker (`packages/deadline`).

Rationale: in ad serving the question is never whether Valkey fails, only what we serve when
it does.

### VII. Replace Mocks, Never Extend Them

- The scaffold marks dummy behavior with `// MOCK(Rx.y):` comments naming the roadmap entry that
  replaces it. A feature that implements behavior MUST remove the markers it replaces, and MUST NOT add new mock behavior to production code.
  Calling an existing mock (for example the dev bearer token in `packages/auth`) is not new mock
  behavior; its marker stays until the feature that replaces it.
- Test doubles (for example `InMemoryBus`, `InMemoryOutbox`, `InMemoryCampaignStore`) live in a
  `testing` export of the package whose interface they implement, or in `packages/testkit`, and
  are never imported by production code. When a feature replaces a mock in-memory implementation,
  it moves the class to that `testing` export and drops its marker. `apps/sim` is test tooling, not production code; its
  markers mark simplifications of the simulator.
- A feature that touches infrastructure is done only when its success criteria pass against the
  Compose profiles it needs (`core` by default, plus `obs`, `stream` or `ai`). Pure-package
  features need only their unit tests.

Rationale: a mock that grows features becomes a second, untested implementation.

## Technology Constraints

- Stack per [ADR 0007](../../docs/adr/0007-bun-hono-react-tanstack.md): Bun (runtime, package
  manager, test runner, bundler), TypeScript, Hono for every backend HTTP service, React with
  TanStack Router and TanStack Query for the console (which serves its HTML import with
  `Bun.serve({ routes })`), Zod for validation. `CLAUDE.md` rules apply: Bun APIs (`Bun.serve`,
  `Bun.sql`, `Bun.redis`, `Bun.file`) instead of Node libraries; no Express, Vite, `pg` or
  `ioredis`.
- Each workspace declares every dependency it imports (isolated linker). Versions shared by more
  than one workspace come from the root catalog.
- Infrastructure is limited to the Compose services in ARCHITECTURE.md. Adding an engine (for
  example Temporal or Redpanda Connect) requires a new ADR.

## Development Workflow

- Work is planned in [ROADMAP.md](../../ROADMAP.md). Each feature implements one roadmap entry and
  names its ID (for example `R1.7`) at the start of its spec's Input description; the roadmap links back
  to the spec folder.
- Tests: `bun test` runs unit tests only and needs no infrastructure. Tests that need Compose
  services are named `*.integration.test.ts`, are excluded from `bun test` in `bunfig.toml`, and
  run with `bun run test:integration` (both set up in R0.1). How to write each kind of test is in
  [docs/testing.md](../../docs/testing.md).
- Gates for every feature: `bun run typecheck`, `bun test`, `bun run roadmap:graph --check` and
  the integration tests it touches pass; `/speckit-analyze` reports no CRITICAL issues before `/speckit-implement`;
  `/speckit-converge` finds no remaining tasks before the roadmap entry is marked done.
- Specs are living: when intended behavior changes, update `spec.md` first, then regenerate
  `plan.md` and `tasks.md`. Durable design changes go to ARCHITECTURE.md or a new ADR, not only
  into a spec.

## Governance

- Where a spec or plan conflicts with this constitution, the spec or plan changes. There are no
  per-plan exceptions: if a MUST is wrong, amend it first.
- An amendment MUST cite the ADR that records the decision, new or existing. Accepted ADRs are
  never edited to reverse them; a new ADR supersedes them.
- Versioning: MAJOR for removing or redefining a principle, MINOR for adding a principle or
  materially expanding one, PATCH for wording.
- Each `plan.md` fills its Constitution Check from Principles I–VII.

**Version**: 1.0.0 | **Ratified**: 2026-12-11 | **Last Amended**: 2026-12-11
