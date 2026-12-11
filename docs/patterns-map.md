# Patterns map

An ad platform is several well-known kinds of system run together. This page names the software
design, system design and architecture patterns behind open-sirius, and points to where each one
lives in this repository. Use it to find your way in, or to explain the design to someone who
knows the patterns but not ad tech.

This page only points to the design. It does not decide anything. Budgets, keys, topics and failure
rules are defined in [ARCHITECTURE.md](../ARCHITECTURE.md), the
[constitution](../.specify/memory/constitution.md) and the [ADRs](adr/README.md). Each row
links there. When a link and this page disagree, the link wins: fix this page.

**Reading the tables.** *Home* is the code or doc where the pattern lives. *Roadmap* is the entry that
builds the real behavior. Most code is still scaffolded with `// MOCK(Rx.y)` markers, so a
package listed here may hold only the interface for now.

## The eight systems inside open-sirius

| System | Same problem elsewhere | open-sirius apps | Main sections |
|---|---|---|---|
| 1. Low-latency decision service | Search ranking, fraud scoring, feature flags | `ad-server`, `snapshot-builder` | [Flow 1](../ARCHITECTURE.md#1-control-plane--hot-path), [Flow 2](../ARCHITECTURE.md#2-ad-request) |
| 2. Real-time marketplace with deadlines | Travel search, order routing | `rtb-gateway` | [Flow 2](../ARCHITECTURE.md#2-ad-request), [M3](../ROADMAP.md#m3-programmatic) |
| 3. Media delivery | Video streaming, image services | `ssai-stitcher`, `media-worker`, `log-ingest` | [Flow 6](../ARCHITECTURE.md#6-creative-upload-and-renditions), [M4](../ROADMAP.md#m4-audio-delivery), [M7](../ROADMAP.md#m7-podcast-monetization) |
| 4. Event ingestion and analytics | Product analytics, telemetry | `tracker`, `stream-workers`, ClickHouse, `reporting-api` | [Flow 3](../ARCHITECTURE.md#3-events), [Data](../ARCHITECTURE.md#data) |
| 5. Distributed counters and rate limits | API rate limiters, quotas | `stream-workers`, `pacing-controller`, `ad-server` | [Budget leases](../ARCHITECTURE.md#budget-leases), [Frequency caps](../ARCHITECTURE.md#frequency-caps) |
| 6. Multi-tenant B2B SaaS | CRM, admin consoles | `console`, `campaign-api` | [Domain model](../ARCHITECTURE.md#domain-model), [Shared packages for HTTP](../ARCHITECTURE.md#shared-packages-for-http) |
| 7. Data integration | Fintech aggregation, ETL platforms | `onboarding` | [Flow 5](../ARCHITECTURE.md#5-data-onboarding-the-genai-part), [M5](../ROADMAP.md#m5-onboarding-with-ai) |
| 8. Money: ledger and billing | Payments, marketplace payouts | `billing` | [Flow 4](../ARCHITECTURE.md#4-pacing-and-billing), [ADR 0009](adr/0009-billing-from-deduplicated-events.md) |

Two layers cut across all eight: identity, privacy and security, and AI. Each has its own section
below.

## Overall architecture style

| Pattern | How open-sirius applies it | Home | Roadmap |
|---|---|---|---|
| Modular monorepo | One repo; each `apps/*` is a deployable process and each `packages/*` a library | [ADR 0001](adr/0001-bun-monorepo-with-pure-core.md), [Repository layout](../ARCHITECTURE.md#repository-layout) | — |
| Services split by scaling profile | 15 apps, split where load, latency or failure behavior differ (hot path, control plane, pipeline), not one per entity | [System overview](../ARCHITECTURE.md#system-overview), [Apps](../ARCHITECTURE.md#apps) | — |
| Control plane / data plane split | Minutes-scale config and AI on one side, a millisecond-scale hot path on the other, and an event pipeline between them | [Principles](../ARCHITECTURE.md#principles), constitution I | — |
| Functional core, imperative shell (hexagonal) | `decisioning`, `pacing` and `identity` are pure; apps wire I/O around them. This keeps services portable to Go, Rust or Java | constitution IV, [ADR 0001](adr/0001-bun-monorepo-with-pure-core.md) | R1.5, R2.1–R2.4 |
| Dependency rule | Apps import packages; packages never import apps; apps never import apps | constitution IV | — |
| Event-driven architecture | Everything after the ad plays (spend, caps, reports, billing, `burl`) is driven by beacon events | [Flow 3](../ARCHITECTURE.md#3-events), constitution II | R1.7, R1.8 |
| Bounded contexts | Control-plane entities have one owner (`campaign-api`). The hot path sees them only as a snapshot, the pipeline only as events, and imported data only through the canonical model | [Domain model](../ARCHITECTURE.md#domain-model), constitution III | R1.1 |

## 1. Low-latency decision service

| Pattern | How open-sirius applies it | Home | Roadmap |
|---|---|---|---|
| Immutable snapshot + pointer swap | `snapshot-builder` writes a versioned index to MinIO and moves `snapshot:latest`; `ad-server` swaps it in whole. Rollback = move the pointer | [Flow 1](../ARCHITECTURE.md#1-control-plane--hot-path), [ADR 0002](adr/0002-snapshots-in-object-storage.md) | R1.3, R1.4 |
| Precomputation (materialized index) | The decision index is built off the request path, so a request only filters a small candidate set | `packages/decisioning` (`buildIndex`) | R1.3 |
| Read replica in memory | Every `ad-server` holds the whole index in memory; no database read per request | constitution I | R1.4 |
| Offload CPU work to a thread | Snapshots are parsed in a Bun `Worker` and swapped in, so requests don't pause | [Flow 1](../ARCHITECTURE.md#1-control-plane--hot-path), [Bun notes](../ARCHITECTURE.md#bun-notes) | R1.4 |
| Jittered reloads (avoid thundering herd) | Instances reload a new snapshot after a random delay | [Flow 1](../ARCHITECTURE.md#1-control-plane--hot-path) | R1.4 |
| Pipes and filters | Targeting → eligibility → competitive separation → throttle → caps → lease, each a separate step | `packages/decisioning` (`eligible`, `decide`), [Flow 2](../ARCHITECTURE.md#2-ad-request) | R1.5, R1.6 |
| Priority tiers (chain of responsibility) | Direct-sold, then programmatic, then house ads | [Decision priority](../ARCHITECTURE.md#decision-priority) | R1.5, R3.1 |
| Latency budgets per path | Each path has a p99 target, quoted by the constitution | [Latency budgets](../ARCHITECTURE.md#latency-budgets), constitution I | R0.7 measures them |
| Readiness gating | An instance reports ready only after it has loaded a snapshot and can reach its stores | `packages/obs` (`/readyz`), [Flow 1](../ARCHITECTURE.md#1-control-plane--hot-path) | R0.5, R1.4 |
| Stateless horizontal scaling | `ad-server` keeps no shared state of its own, so adding instances adds capacity | [Scaling and bottlenecks](../ARCHITECTURE.md#scaling-and-bottlenecks) | — |

## 2. Real-time marketplace with deadlines

| Pattern | How open-sirius applies it | Home | Roadmap |
|---|---|---|---|
| Scatter-gather | `rtb-gateway` sends bid requests to DSPs in parallel and runs the auction on what comes back in time | [Flow 2](../ARCHITECTURE.md#2-ad-request), `apps/rtb-gateway` | R3.1, R3.2 |
| Deadline propagation | One deadline per request, passed down as `x-deadline-ms`; each call gets `min(own timeout, remaining − margin)`; DSPs get `tmax` | `packages/deadline` (`Deadline`, `DEADLINE_HEADER`), constitution I | R1.5, R3.1 |
| Timeouts, late replies dropped | A late bid is ignored; the auction never waits for it | `packages/deadline` (`TimeoutError`) | R3.1 |
| Circuit breaker | One per DSP and per synchronous dependency; skip the dependency until a probe succeeds | `packages/deadline` (`CircuitBreaker`), constitution VI | R3.1 |
| Bulkhead | Per-DSP request-rate limits and connection pools, so one slow DSP can't starve the others | [Flow 2](../ARCHITECTURE.md#2-ad-request) | R3.1 |
| Connection reuse | Keep-alive pools to each DSP | [Scaling and bottlenecks](../ARCHITECTURE.md#scaling-and-bottlenecks) | R3.1 |
| Adapter per partner | DSP quirks isolated per adapter in `rtb-gateway`; mock DSPs in `apps/sim` | [M11](../ROADMAP.md#m11-yield-money-and-enterprise) | R11.3 |
| Boundary conversion | OpenRTB float prices become integer micros at the `rtb-gateway` boundary and nowhere else | `packages/openrtb` (`cpmToMicros`), [ADR 0010](adr/0010-money-as-integer-micros.md) | R3.1 |
| Wrapper (decorator) for third-party ads | A DSP's `adm` is wrapped in our VAST, so our beacons still fire | `packages/vast` | R3.2 |

## 3. Media delivery

| Pattern | How open-sirius applies it | Home | Roadmap |
|---|---|---|---|
| Server-side stitching | `ssai-stitcher` detects breaks in HLS, asks `ad-server` within the break's lead time, splices audio | `apps/ssai-stitcher`, [Latency budgets](../ARCHITECTURE.md#latency-budgets) | R4.2 |
| Trusted proxy headers | `tracker` accepts the listener's IP and user agent from SSAI callers on its allow-list only | [Flow 3](../ARCHITECTURE.md#3-events) | R4.3 |
| Job queue for heavy work | Upload writes the creative and a transcode job in one transaction; `media-worker` claims it | [Flow 6](../ARCHITECTURE.md#6-creative-upload-and-renditions), [ADR 0004](adr/0004-postgres-outbox-and-job-table.md) | R4.1 |
| Normalize at ingest | Renditions are transcoded and loudness-normalized (EBU R128) once, not per request | `apps/media-worker` | R4.1 |
| Batch log ingestion | `log-ingest` turns CDN logs into beacons using IAB Podcast Measurement rules | `apps/log-ingest`, [standards](domain/standards.md) | R4.4 |
| Download-time insertion | Ads stitched into podcast files at download, with segment caching | [M7](../ROADMAP.md#m7-podcast-monetization) (ADR first) | R7.1, R7.2 |

## 4. Event ingestion and analytics

| Pattern | How open-sirius applies it | Home | Roadmap |
|---|---|---|---|
| Durable log (Kafka / Redpanda) | Every beacon lands in `beacons.raw`; consumers can replay | [Kafka topics](../ARCHITECTURE.md#kafka-topics) | R0.2, R1.7 |
| Ack before reply | `tracker` replies 204 only after `acks=all`; 503 if Kafka is down, so the client retries | [Flow 3](../ARCHITECTURE.md#3-events), [Failure policy](../ARCHITECTURE.md#failure-policy) | R1.7 |
| Signed token (tamper-proof claim check) | Tracking URLs carry an HMAC token with `event_id`, issue time and max age | `packages/events` (`signTracking`, `verifyTracking`) | R0.6, R1.7 |
| Partition by entity ID | Topics keyed by `event_id`, never by line item, so dedupe is local and big campaigns don't create hot partitions | [ADR 0006](adr/0006-event-keying-and-dedupe.md) | R1.7 |
| Idempotent consumer | Dedupe on `(event_id, beacon_type)` in a bounded window per partition | `packages/events` (`dedupeKey`, `DedupeWindow`) | R1.8 |
| Two layers of dedupe | Stream window first, then `ReplacingMergeTree` in ClickHouse as a storage backstop | [ADR 0006](adr/0006-event-keying-and-dedupe.md), [Data](../ARCHITECTURE.md#data) | R1.8, R1.9 |
| Dead-letter queue | Bad records go to `dlq.<topic>` with the original key, for replay | [Kafka topics](../ARCHITECTURE.md#kafka-topics) | R1.8 |
| Raw → clean → rollup (medallion layers) | `beacons.raw` → `beacons.clean` → ClickHouse raw tables → hourly and daily materialized views | [Data](../ARCHITECTURE.md#data), `infra/clickhouse/` | R1.8, R1.9 |
| Lambda-style correction | Fast rollups for reports; billing recomputes each closed day from raw events | [ADR 0009](adr/0009-billing-from-deduplicated-events.md) | R1.9, R2.5 |
| CQRS | Writes go to Postgres through `campaign-api`; reads for reports come from ClickHouse through `reporting-api` | [Apps](../ARCHITECTURE.md#apps) | R1.9, R2.6 |
| Sampling | Only 1–5% of losing bids go to `auctions`; traces sampled at about 1% | [Kafka topics](../ARCHITECTURE.md#kafka-topics), [Observability](../ARCHITECTURE.md#observability) | R3.3, R0.7 |
| Schema registry | Zod in `packages/schema` exported to JSON Schema for Redpanda's registry | [Data](../ARCHITECTURE.md#data) | R0.6 |

## 5. Distributed counters and rate limits

| Pattern | How open-sirius applies it | Home | Roadmap |
|---|---|---|---|
| Count from the fact, not the intent | Spend, caps, billing and `burl` come only from clean impressions; a lease draw at decision time is a reservation | constitution II, [ADR 0003](adr/0003-count-at-impression-with-budget-leases.md) | R2.2 |
| Leases (reservations) | Each `ad-server` takes a slice of budget through a Lua script and spends it locally, so Valkey traffic scales with instances, not requests | [Budget leases](../ARCHITECTURE.md#budget-leases), `packages/pacing` (`grantLease`, `leaseSize`) | R2.4 |
| Stated error bound | Each budget mechanism states its maximum overspend and the alert when it's exceeded | constitution II, [Budget leases](../ARCHITECTURE.md#budget-leases) | R2.4 |
| Feedback control loop | `pacing-controller` compares spend with plan and nudges a throttle probability (proportional, PI if needed) | `packages/pacing` (`nextThrottle`, `plannedRatio`), [Flow 4](../ARCHITECTURE.md#4-pacing-and-billing) | R2.3 |
| Probabilistic throttling | `ad-server` serves a line item with the cached probability in `pace:{li}` | [State and counters](../ARCHITECTURE.md#state-and-counters) | R2.3 |
| Windowed counters with TTL | Frequency caps as `fc:{listener}:…` keys whose TTL equals the window | `packages/pacing` (`capKey`), [Frequency caps](../ARCHITECTURE.md#frequency-caps) | R2.2 |
| Shard by hash tag | Cap keys share a hash tag on the listener, so one `MGET` reads all caps from one shard | [Frequency caps](../ARCHITECTURE.md#frequency-caps) | R2.2, R10.6 |
| Write coalescing | Workers sum spend in memory and flush with `HINCRBY` every second | [State and counters](../ARCHITECTURE.md#state-and-counters) | R2.2 |
| Single writer | Every counter has exactly one writing service | constitution III, [State and counters](../ARCHITECTURE.md#state-and-counters) | — |

## 6. Multi-tenant B2B SaaS

| Pattern | How open-sirius applies it | Home | Roadmap |
|---|---|---|---|
| Transactional outbox | A campaign change and its outbox row are written in one transaction; `snapshot-builder` polls with `FOR UPDATE SKIP LOCKED` | [ADR 0004](adr/0004-postgres-outbox-and-job-table.md), `packages/db` | R0.3, R1.3 |
| Contract-first API with typed clients | Hono routers in `packages/api` validated with Zod; the console calls them through `hc` RPC clients | [Shared packages for HTTP](../ARCHITECTURE.md#shared-packages-for-http), constitution V | R1.1, R1.2 |
| Router factory (dependency injection) | Each router takes its store as an argument; the owning app mounts it with the real one, tests with a double | `packages/api` | R1.1 |
| Backend for frontend / proxy | The console proxies `/api/<service>` and forwards the session cookie (default until R0.8 confirms it) | [ADR 0011](adr/0011-better-auth-for-control-plane.md) | R0.8 |
| Tenant = billing account | Organizations are advertiser accounts; `tenant` leads the ClickHouse sort key | [Domain model](../ARCHITECTURE.md#domain-model), [ADR 0011](adr/0011-better-auth-for-control-plane.md) | R0.8, R11.7 |
| Shared design system | shadcn/ui primitives in `packages/ui` | `packages/ui` | R1.2 |
| Value object for money | Integer micros (`Micros`) everywhere, one currency per account | [ADR 0010](adr/0010-money-as-integer-micros.md), `packages/schema` | — |

## 7. Data integration

| Pattern | How open-sirius applies it | Home | Roadmap |
|---|---|---|---|
| Canonical data model | One model in `packages/schema` that every source maps into | constitution V, `packages/schema` | R0.6 |
| Anti-corruption layer (adapter per source) | One connector per source in `packages/connectors` | `packages/connectors` | R5.1 |
| Data profiling | Field statistics on a sample before any mapping is proposed | [Flow 5](../ARCHITECTURE.md#5-data-onboarding-the-genai-part) | R5.1 |
| Versioned mapping registry | Each mapping version needs a person's approval | [State and counters](../ARCHITECTURE.md#state-and-counters) | R5.3 |
| Backfill + live sync as jobs | History and ongoing sync run as Postgres job-table jobs | [ADR 0004](adr/0004-postgres-outbox-and-job-table.md) | R5.4 |
| Firewall between imported and delivery data | Onboarded records never feed spend, caps or billing | constitution II | R5.4 |

## 8. Money: ledger and billing

| Pattern | How open-sirius applies it | Home | Roadmap |
|---|---|---|---|
| Append-only ledger | One close per account per day; corrections are adjustment entries on a later day, never edits | [ADR 0009](adr/0009-billing-from-deduplicated-events.md), [Data](../ARCHITECTURE.md#data) | R2.5 |
| Recompute from source of truth | The close recomputes from deduplicated clean events, not from incremental rollups | [ADR 0009](adr/0009-billing-from-deduplicated-events.md) | R2.5 |
| Closing window with grace period | A day closes at local midnight plus at least the token's maximum age, so no late beacon can change it | [Data](../ARCHITECTURE.md#data) | R2.5 |
| Bill on delivery | DSPs get `burl` only when the ad plays, fired by `stream-workers` with retries | constitution II | R3.4 |
| Integer money | No floats past the OpenRTB boundary | [ADR 0010](adr/0010-money-as-integer-micros.md) | — |

## Identity, privacy and security

| Pattern | How open-sirius applies it | Home | Roadmap |
|---|---|---|---|
| Fixed resolution order | Device ID with consent → first-party ID → IP + UA hash (caps only) | [Listener identity](../ARCHITECTURE.md#listener-identity), `packages/identity` | R2.1 |
| Consent as data | TCF 2.2 / GPP checked before identity steps and passed to DSPs | [standards](domain/standards.md) | R2.1, R3.1 |
| Privacy-safe telemetry | No listener IDs, IPs, device IDs or tokens in spans, logs or exceptions; `packages/obs` redacts | [Observability](../ARCHITECTURE.md#observability) | R0.7 |
| Untrusted inbound context | Ingress apps ignore inbound baggage and re-sample remote parents | [Observability](../ARCHITECTURE.md#observability) | R0.7 |
| Supply-chain transparency | `schain`, `sellers.json`, `ads.txt` | [M3](../ROADMAP.md#m3-programmatic) | R3.5 |
| Invalid-traffic filtering | GIVT lists now; rate-based SIVT later | [Flow 3](../ARCHITECTURE.md#3-events) | R1.8, R9.5 |
| Data-subject requests | Deletion and access requests propagated across stores | [M9](../ROADMAP.md#m9-data-identity-and-measurement) | R9.10 |

## AI

| Pattern | How open-sirius applies it | Home | Roadmap |
|---|---|---|---|
| AI only in the control plane | No LLM in the hot path, `stream-workers` or `log-ingest` | [ADR 0005](adr/0005-genai-in-control-plane-only.md), constitution I | — |
| Propose, then verify | A model proposes a mapping; deterministic validators and a person decide | `packages/ai`, [Flow 5](../ARCHITECTURE.md#5-data-onboarding-the-genai-part) | R5.3 |
| Gateway with model routing and spend caps | LiteLLM (Ollama offline) in the `ai` Compose profile | [Infrastructure](../ARCHITECTURE.md#infrastructure-docker-compose) | R5.2 |
| Prompt registry and evals | Versioned prompts, scored outputs, cost tracking | `packages/ai` | R5.2 |
| Precompute for the hot path | Speech-to-text and classification run offline; targeting reads the labels | [M9](../ROADMAP.md#m9-data-identity-and-measurement) | R9.3 |

## Reliability and operations

| Pattern | How open-sirius applies it | Home | Roadmap |
|---|---|---|---|
| Explicit failure policy per dependency | A row per dependency: what is served when it's down | [Failure policy](../ARCHITECTURE.md#failure-policy), constitution VI | — |
| Fail open vs fail closed | Caps fail open (availability); paid leases fail closed (correctness of money) | [Failure policy](../ARCHITECTURE.md#failure-policy) | R2.2, R2.4 |
| Graceful degradation | House ads when nothing paid can serve; stale snapshot keeps serving | [Decision priority](../ARCHITECTURE.md#decision-priority) | R1.5 |
| Job table with retries | Attempts, backoff, visibility timeout and a dead state | [ADR 0004](adr/0004-postgres-outbox-and-job-table.md), `packages/db` | R0.4 |
| Distributed tracing | One SERVER span per request, CLIENT spans for outbound calls, trace context through Kafka headers | [Observability](../ARCHITECTURE.md#observability), [ADR 0012](adr/0012-signoz-for-observability.md) | R0.7 |
| Non-blocking telemetry | Bounded batch export, dropped when the collector is down | [Observability](../ARCHITECTURE.md#observability) | R0.7 |
| Multi-region cells | Per-region snapshots and Valkey, geo-routing | [M10](../ROADMAP.md#m10-publisher-reach) (ADR first) | R10.6 |

## Engineering process

| Pattern | How open-sirius applies it | Home |
|---|---|---|
| Architecture decision records | One page per decision; superseded, never edited | [ADR index](adr/README.md) |
| Spec-driven development | One roadmap entry = one Spec Kit feature; gates before implementation | [ADR 0008](adr/0008-spec-driven-development.md), constitution |
| Contract tests both sides run | Each contract has one home and a test there; golden fixtures stand in for external consumers | constitution V, `packages/testkit` |
| Fitness functions | `/speckit-analyze` gates, `roadmap:graph --check`, typecheck, isolated linker | constitution, [testing.md](testing.md) |
| Strangler-style mock replacement | `// MOCK(Rx.y)` markers replaced entry by entry; mocks never grow | constitution VII |
| Simulation as test harness | `apps/sim`: mock DSPs, fake listeners, load tests | `apps/sim` |

## Patterns we deliberately don't use (yet)

| Pattern | Why not | Revisit when |
|---|---|---|
| Event sourcing for campaign config | The outbox plus a full snapshot rebuild is simpler, and the hot path never needs history | Audit needs outgrow the ledger and review trail (R8.1) |
| Workflow engine (Temporal) | The Postgres job table covers onboarding and transcoding | M5 workflows outgrow it ([Infrastructure](../ARCHITECTURE.md#infrastructure-docker-compose)) |
| Change data capture / Redpanda Connect | The outbox is polled directly | A second consumer needs the change stream ([ADR 0004](adr/0004-postgres-outbox-and-job-table.md)) |
| Config through Kafka | Snapshots exceed Kafka's message limit; new instances need the current version directly | — ([ADR 0002](adr/0002-snapshots-in-object-storage.md)) |
| Probabilistic sketches (HyperLogLog, Bloom) | No unique-reach counts or large membership checks yet | Reach reporting or SIVT (R9.5) |
| Load shedding at the ad server | Not designed; today only DSP-side limits exist | Load tests in R2.7 show overload |
| Micro-frontends | One console app is enough | A second front-end team appears |

## Open questions this map surfaces

These are not decisions. Each one belongs in an ADR or a roadmap plan before it is built.

- **Overload behavior of `ad-server`.** There is no row for "too many requests" in the
  [failure policy](../ARCHITECTURE.md#failure-policy). R2.7's load test is the natural place to decide on
  shedding or queuing.
- **Double-entry vs single-entry ledger.** [ADR 0009](adr/0009-billing-from-deduplicated-events.md)
  makes the ledger append-only but doesn't say whether entries are double-entry. R2.5's plan or
  R11.4's ADR should state it.
- **Reach and unique counts.** If reports need unique listeners, choose exact counting or a sketch in
  ClickHouse, and record the choice (R9.x).
