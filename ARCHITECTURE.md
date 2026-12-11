# open-sirius: architecture

An open-source, AdsWizz-style audio ad platform, built as a Bun monorepo.

Related docs:
- [Capabilities and limits](docs/capabilities.md), including the living [open risks](docs/capabilities.md#open-risks)
- [Decision records](docs/adr/README.md): the reasons behind the choices below
- [Roadmap](ROADMAP.md): what gets built, in what order (entry IDs such as R1.7)
- [Local development](docs/development.md): setup, env, ports and the Compose topology
- Domain: [Ad tech 101](docs/domain/ad-tech-101.md), [Standards](docs/domain/standards.md), [Glossary](docs/domain/glossary.md)

## Stack

| Layer | Choice |
|---|---|
| Runtime, package manager, test runner, bundler | Bun |
| Language | TypeScript |
| HTTP services | Hono, served with `Bun.serve({ fetch: app.fetch })`; shared bootstrap in `packages/obs` (the console instead uses `Bun.serve({ routes })` for its HTML import) |
| API contracts | Hono routers in `packages/api`, validated with Zod through `@hono/zod-validator` |
| Console client | Hono RPC (`hc`) clients, called with TanStack Query (wired in R1.2) |
| Console UI | React + TanStack Router (code-based routes), bundled with Bun HTML imports |
| Shared UI | shadcn/ui primitives on Tailwind v4 (`bun-plugin-tailwind`) in `packages/ui` |
| Schemas | Zod |
| Postgres access | Drizzle over `Bun.sql` |
| Valkey access | `Bun.redis` |
| Auth | Better Auth, hosted by `console` ([ADR 0011](docs/adr/0011-better-auth-for-control-plane.md), R0.8; a dev-token mock until then) |
| Monorepo | Bun workspaces + catalog, `bun run --filter`; no Turborepo or Nx |

Versions are pinned in the root [package.json](package.json) catalog. Why these choices, and how they follow Better-T-Stack conventions with documented divergences: [ADR 0007](docs/adr/0007-bun-hono-react-tanstack.md).

## Principles

- **Modular monorepo.** Each `apps/*` entry is a deployable process. Each `packages/*` entry is a library.
- **Dependency rule.** Apps import packages, never the other way. Pure packages (`decisioning`, `pacing`, `identity`) do no I/O and import nothing with side effects.
- **Hot path vs control plane.** The ad request path reads only in-memory state and Valkey. It never calls Postgres or an LLM.
- **Events are the source of truth for delivery.** Spend, frequency caps, reports and billing are counted from impressions, never from decisions. Many ads that are fetched never play.
- **One owner per piece of state.** Each counter or snapshot has exactly one writer (see [State and counters](#state-and-counters)).
- **Money is integer micros.** Prices, budgets, spend and the ledger use integer micros of the account's single currency ([ADR 0010](docs/adr/0010-money-as-integer-micros.md)).
- **Swappable services.** The ad logic sits in pure packages, so any service can be ported to Go, Rust or Java if Bun hits its limits. Porting one service doesn't change the design.

## Latency budgets

| Path | Target | What it can touch |
|---|---|---|
| Direct-sold decision | p99 < 15 ms | In-memory index, one pipelined Valkey read |
| Decision with RTB | One deadline for the whole request, from OpenRTB `tmax` (default 250 ms) | The above, plus DSP calls within the remaining time |
| Beacon (`tracker`) | p99 < 30 ms, including the Kafka ack | Kafka only |
| SSAI decision (`ssai-stitcher`) | Within the ad break's lead time, passed to `ad-server` as `x-deadline-ms` | `ad-server` |
| Campaign change → live | < 30 s | Control plane |
| Impression → report | < 2 min | Pipeline |

Audio players usually fetch ads before the break starts, so they tolerate an RTB budget that video wouldn't. Each service passes the remaining time down as an `x-deadline-ms` header. Downstream calls get `min(own timeout, remaining − safety margin)`.

The [constitution](.specify/memory/constitution.md) quotes these numbers, so changing one here needs a constitution amendment.

## System overview

```mermaid
flowchart LR
  subgraph control["Control plane"]
    console[console]
    campaign[campaign-api]
    snap[snapshot-builder]
    pacer[pacing-controller]
    onboarding[onboarding]
    media[media-worker]
    reporting[reporting-api]
    billing[billing]
  end

  subgraph hot["Hot path"]
    ad[ad-server]
    rtb[rtb-gateway]
    tracker[tracker]
  end

  subgraph pipeline["Event pipeline"]
    logingest[log-ingest]
    workers[stream-workers]
  end

  pg[(Postgres)]
  minio[(MinIO)]
  valkey[(Valkey)]
  kafka[("Redpanda / Kafka")]
  ch[(ClickHouse)]
  player["player / app"]
  ssai[ssai-stitcher]
  dsps["DSPs / mock DSPs"]
  cdn["CDN / podcast logs"]

  console --> campaign
  reporting --> console
  ad -- "OpenRTB, remaining deadline" --> rtb
  campaign -- "rows + outbox" --> pg
  pg -- poll outbox --> snap
  snap -- versioned snapshot --> minio
  snap -- pointer --> valkey
  pacer -- throttles --> valkey
  onboarding --> pg
  media --> minio
  minio -- load snapshot --> ad
  ad <--> valkey
  player -- ad request --> ad
  ssai -- ad request --> ad
  rtb --> dsps
  player -- beacons --> tracker
  ssai -- server-side beacons --> tracker
  cdn --> logingest
  tracker -- beacons.raw --> kafka
  logingest -- beacons.raw --> kafka
  kafka --> workers
  workers -- beacons.clean --> kafka
  workers -- "spend, caps" --> valkey
  workers -- burl --> dsps
  kafka -- Kafka engine --> ch
  ch --> pacer
  ch --> reporting
  ch --> billing
  billing -- ledger --> pg
```

## Repository layout

The tree is the index of the target design, one line per package. Each `packages/*/src/index.ts` (`index.tsx` in `ui`) starts with a TSDoc header that holds the detail: purpose, `Pure: yes|no`, `Contract home for: …` and `Roadmap:` entry IDs. App responsibilities are in the [Apps](#apps) table.

```
open-sirius/
├─ apps/                  # 15 deployable processes, one row each in the Apps table
│  ├─ ad-server/   rtb-gateway/   tracker/   log-ingest/   stream-workers/
│  ├─ ssai-stitcher/   campaign-api/   snapshot-builder/   pacing-controller/
│  ├─ billing/   media-worker/   onboarding/   reporting-api/   console/   sim/
├─ packages/
│  ├─ schema/             # canonical model and event schemas: Zod → JSON Schema (single source of truth)
│  ├─ openrtb/            # OpenRTB 2.6 types, validators, fixtures
│  ├─ vast/               # VAST builder and parser, macro expansion
│  ├─ decisioning/        # pure: targeting, eligibility, ranking, competitive separation, index format
│  ├─ pacing/             # pure: lease math and lease script, throttle controller, frequency-cap windows
│  ├─ identity/           # pure: listener ID resolution order
│  ├─ events/             # signed tracking token, topic names and keys, dedupe keys, Kafka producer/consumer wrappers
│  ├─ deadline/           # deadline header propagation, timeouts, per-dependency circuit breaker
│  ├─ db/                 # Drizzle schemas, migrations, outbox table and poller, job table
│  ├─ connectors/         # one adapter per data source → canonical model (anti-corruption layer)
│  ├─ ai/                 # LLM client, prompt registry, evals, cost tracking
│  ├─ api/                # control-plane Hono routers (contracts) + typed Hono RPC clients
│  ├─ obs/                # createService/serve/every, OpenTelemetry setup, logger, metrics, trace sampling
│  ├─ config/             # typed env config and service ports (Bun loads .env automatically)
│  ├─ auth/               # Better Auth config and session middleware (R0.8; dev-token mock today)
│  ├─ ui/                 # shared React components
│  └─ testkit/            # fixtures, contract tests, golden VAST and OpenRTB files
├─ infra/
│  ├─ compose/            # docker-compose.yml, split into profiles; stream/ is the sample HLS station
│  └─ clickhouse/         # ClickHouse table migrations (R0.5)
├─ docs/                  # capabilities, ADRs, domain notes, local development
├─ specs/                 # one folder per Spec Kit feature
├─ .specify/              # Spec Kit templates and the constitution
├─ scripts/               # repo tooling, such as the roadmap graph
├─ ROADMAP.md             # order, scope and status of work
├─ bunfig.toml            # test configuration (R0.1)
└─ package.json           # workspaces, version catalog, scripts
```

Each app has `src/app.ts` (the Hono app), `src/index.ts` (starts it), `src/app.test.ts` and a `README.md` that covers its endpoints today, how to run it and what is still mocked. Design stays in this file.

### Shared packages for HTTP

- **`packages/api`** holds the control-plane API contracts as Hono routers, following the Better-T-Stack `packages/api` convention. Each router is a factory that takes its dependencies (a store or data source), so the owning app mounts it with real implementations: `campaign-api` mounts the campaign routes, `reporting-api` the report routes and `onboarding` the source-mapping routes. Inputs are validated with Zod through `@hono/zod-validator`. The package also exports typed Hono RPC (`hc`) clients built from each router's type, which the console calls through TanStack Query (from R1.2). The console never imports another app, which keeps the dependency rule.
- **Console → services (default set by [ADR 0011](docs/adr/0011-better-auth-for-control-plane.md), confirmed in R0.8's plan).** Default: the console proxies `/api/<service>` and forwards the session cookie. Today's console pages assume the console proxies `/api/<service>` to each service through its `Bun.serve` routes. The alternative is calling the services directly with CORS. The plan also decides how auth headers and `x-deadline-ms` are forwarded and what the console shows when a service is down.
- **`packages/obs`** has `createService()`, which returns a Hono app with `GET /healthz`, `GET /readyz` (backed by an optional readiness check) and request logging; `serve()`, which starts it with `Bun.serve({ fetch: app.fetch })`; and `every()`, a logged interval timer for periodic jobs such as `pacing-controller`.
- **`packages/ui`** has the console's shadcn/ui primitives and a few compositions on them. Tailwind v4 runs through `bun-plugin-tailwind`: `apps/console/bunfig.toml` for the dev server and `apps/console/build.ts` for the compiled build.

### Root `package.json`

The root [package.json](package.json) defines the workspaces (`apps/*`, `packages/*`) and the shared version catalog. Workspaces reference each other as `"workspace:*"` and take shared versions as `"catalog:"`.
Its `scripts` are the project's commands; setup and usage are in [docs/development.md](docs/development.md). There is no Turborepo or Nx; add one only when task caching starts to matter.

### Current status

Scaffolded with mocks: see the [README](README.md) status line, and [ROADMAP.md](ROADMAP.md) for progress. Code still marked `// MOCK(Rx.y)` is replaced by roadmap entry Rx.y.

## Apps

| App | Responsibility | Reads | Writes |
|---|---|---|---|
| `ad-server` | Pick an ad, return VAST with tracking URLs that carry a signed `event_id` | In-memory index, cached throttles, Valkey (caps, leases) | Valkey (lease grants only) |
| `rtb-gateway` | Send OpenRTB to DSPs in parallel within the remaining deadline, run the auction, enforce `pmp.deals` | Snapshot (deals, floors) | `auctions` (sampled) |
| `tracker` | Validate the signature, produce to Kafka, reply 204 after the ack | — | `beacons.raw` |
| `log-ingest` | Turn CDN and podcast download logs into beacons using IAB Podcast Measurement 2.x rules | MinIO / CDN logs | `beacons.raw` |
| `stream-workers` | Dedupe, filter invalid traffic (GIVT; rate-based SIVT is [R9.5](ROADMAP.md#m9-data-identity-and-measurement)), update spend and cap counters, fire `burl` | `beacons.raw` | `beacons.clean`, Valkey, `dlq.*` |
| `ssai-stitcher` | Detect ad breaks in HLS, fetch decisions, stitch audio, fire beacons for the listener | `ad-server` | `tracker` |
| `campaign-api` | CRUD for the control plane (see [Domain model](#domain-model)); writes an outbox row in the same transaction; stores uploaded creative audio and enqueues transcode jobs | Postgres | Postgres, outbox, job table (transcode), MinIO (creative sources) |
| `snapshot-builder` | Poll the outbox, collect changes for 5–10 s, build the index, publish a pointer | Postgres | MinIO, Valkey |
| `pacing-controller` | Compare spend to plan, write a throttle probability per line item | Valkey, ClickHouse, Postgres (plans) | Valkey |
| `billing` | Daily close from deduplicated clean events into an immutable ledger | ClickHouse, Postgres (accounts, prices) | Postgres (ledger, job table) |
| `media-worker` | Transcode creatives to standard renditions, normalize loudness | MinIO, job table | MinIO (rendition files), job status; reports finished renditions to `campaign-api` |
| `onboarding` | Profile a source, propose a mapping, validate, review, backfill | Connectors, Postgres (including auth sessions, read only, from R0.8) | Mapping registry, job table (backfill, sync); where synced records land is decided in R5.4 (they never feed spend, caps or billing) |
| `reporting-api` | Delivery, pacing and revenue reports | ClickHouse; auth sessions in Postgres (read only, from R0.8) | — |
| `console` | Operator UI (React, TanStack Router and Query) | Calls `campaign-api`, `reporting-api`, `onboarding` through Hono RPC and TanStack Query (from R1.2; routing is an [open decision](#shared-packages-for-http)) | Auth tables through its Better Auth handler (R0.8, [ADR 0011](docs/adr/0011-better-auth-for-control-plane.md)) |
| `sim` | Mock DSPs, fake listeners, load tests | — | — |

## Domain model

The control-plane entities and how they relate. `campaign-api` owns every entity here (R1.1; deals and floors R3.3; renditions R4.1). Field-level detail lives in `packages/db` and `packages/schema`; terms are defined in the [glossary](docs/domain/glossary.md).

```mermaid
erDiagram
  PUBLISHER ||--o{ ZONE : owns
  PUBLISHER ||--o{ DEAL : offers
  ZONE ||--o{ FLOOR : "priced by"
  DEAL }o--o{ ZONE : covers
  ADVERTISER ||--o{ CAMPAIGN : runs
  CAMPAIGN ||--o{ LINE_ITEM : contains
  LINE_ITEM }o--o{ ZONE : targets
  LINE_ITEM ||--o{ CREATIVE : rotates
  CREATIVE ||--o{ RENDITION : "transcoded into"

  ADVERTISER {
    string id
    string time_zone "billing day"
    string currency "one per account"
  }
  CAMPAIGN {
    string id
    string time_zone "pacing, day-parts"
    json day_parts "inherited by line items"
  }
  LINE_ITEM {
    string id
    int budget_micros
    datetime flight_start
    datetime flight_end
    json targeting
    int cpm_micros
    bool is_house "unbudgeted"
  }
  CREATIVE {
    string id
    string source_url "MinIO"
  }
  RENDITION {
    string id
    string media_url "MinIO"
  }
  DEAL {
    string id
    int floor_cpm_micros
  }
  FLOOR {
    string id
    int floor_cpm_micros
  }
```

- **Tenant.** The `tenant` in the ClickHouse sort key ([Data](#data)) is the advertiser account, the unit of billing and reporting. Publishers own zones. Multi-tenant isolation beyond that is [R11.7](ROADMAP.md#m11-yield-money-and-enterprise).
- **Time.** Time zone and day-parts live on the campaign, and its line items inherit them; pacing uses them. The advertiser's own time zone sets its billing day.
- **House line items** are unbudgeted. They serve when nothing paid wins and when leases fail closed (see [Decision priority](#decision-priority)).
- **Snapshot.** Zones, active line items with their campaign's time zone and day-parts, creatives, renditions, deals and floors go into the decision index ([flow 1](#1-control-plane--hot-path)). `ad-server` and `rtb-gateway` load it.

## State and counters

Every piece of mutable state has exactly one writer.

| State | Writer | Where | Notes |
|---|---|---|---|
| Campaign config | `campaign-api` | Postgres | Source of truth for the control plane |
| Auth users, sessions, organizations | `console` (Better Auth handler) | Postgres | Control-plane APIs only read sessions, with session refresh off and read-only credentials ([ADR 0011](docs/adr/0011-better-auth-for-control-plane.md), R0.8) |
| Outbox | `campaign-api` (rows) | Postgres | `snapshot-builder` only marks rows done |
| Decision index | `snapshot-builder` | MinIO, `snapshots/v{N}` | Prebuilt and immutable; pointer in Valkey `snapshot:latest`, also set by `snapshot-builder` on rollback |
| Actual spend | `stream-workers` | Valkey `spend:{li}` | Counted from clean impressions only, in micros. Each worker sums in memory and flushes with `HINCRBY` every 1 s |
| Budget leases | `ad-server` | Valkey `lease:{li}` | Granted by a Lua script only while spend plus active leases is below budget; key layout and script live in `packages/pacing` |
| Pacing throttle | `pacing-controller` | Valkey `pace:{li}` | Probability 0–1; `ad-server` refreshes it in the background every 10 s |
| Frequency caps | `stream-workers` | Valkey `fc:{listener}:…` (exact layout: `capKey()` in `packages/pacing`) | Incremented on impression, with TTL = window |
| Billing ledger | `billing` | Postgres | Append-only. One close per account per day; later corrections are adjustment entries ([ADR 0009](docs/adr/0009-billing-from-deduplicated-events.md)) |
| Job table | the producer of each job type: `campaign-api` (transcode), `billing` (daily close), `onboarding` (backfill, sync) | Postgres | Workers update only processing fields: status, attempts, lock and visibility timeout, result |
| Creative source files | `campaign-api` | MinIO | Uploaded audio |
| Rendition files | `media-worker` | MinIO | Transcoded, loudness-normalized audio |
| Rendition records | `campaign-api` | Postgres + outbox | `media-worker` reports finished renditions to `campaign-api`, so they reach the snapshot ([flow 6](#6-creative-upload-and-renditions)) |
| Mapping registry | `onboarding` | Postgres | Versioned; a person approves each version |
| Events and rollups | ClickHouse's Kafka engine and materialized views (topics written by `stream-workers` and `rtb-gateway`) | ClickHouse | Fed only from `beacons.clean` and `auctions`; tables defined in `infra/clickhouse/` |

### Budget leases

- An `ad-server` instance asks for a lease of up to N micros of spend for T seconds. It decides locally, reserving each ad's price from the lease, until the lease runs out or expires.
- The Lua script grants a lease only if `spend + active leases < budget`. Expired leases drop out of the active set on their own.
- Size leases from the pacing rate (about 10–30 s of planned spend).
- This keeps Valkey traffic per line item proportional to the number of instances, not to request volume. That avoids hot keys.
- **Overspend bound:** instances × lease size, plus ads fetched but not yet played, bounded by the tracking token's maximum age ([ADR 0009](docs/adr/0009-billing-from-deduplicated-events.md)). A beacon older than the maximum age is rejected, so an ad can't add spend after that. Alert when real overspend exceeds the bound (R2.4).
  - Example for the first term: at a planned pace of $50/h (13,889 micros/s), a 20 s lease is 277,778 micros. With 8 instances that term is 2,222,222 micros, about $2.22. Ads fetched within the token's maximum age that play late come on top.

```mermaid
flowchart LR
  ad[ad-server]
  lua{{"lease Lua script"}}
  lease[("lease:{li}")]
  spend[("spend:{li}")]
  pace[("pace:{li}")]
  workers[stream-workers]
  ch[(ClickHouse)]
  pacer[pacing-controller]
  plan[("Postgres: plan")]

  ad -- "request lease" --> lua
  spend --> lua
  lua -- "grant if spend + leases below budget" --> lease
  lease --> ad
  ad -- "VAST, then clean impressions" --> workers
  workers -- "HINCRBY every 1 s" --> spend
  workers -- "beacons.clean" --> ch
  ch --> pacer
  spend --> pacer
  plan --> pacer
  pacer -- "every 30–60 s" --> pace
  pace -- "reread every 10 s" --> ad
```

### Frequency caps

- Cap keys use a Valkey Cluster hash tag on the listener ID (`fc:{listener}:…`), so one `MGET` per request reads every relevant cap from one shard.
- They're incremented on the impression, not the decision. A small overshoot from in-flight ads is accepted, as is normal in the industry.

### Listener identity

`packages/identity` resolves one `listener_id` per request in a fixed order:
1. Device advertising ID, when there's consent.
2. The app's first-party ID.
3. A hash of IP + user agent, used for frequency caps only and never for cross-publisher reach.

Consent (TCF 2.2 / GPP) is checked before steps 1 and 3.

### Failure policy

| Dependency down | Behavior | Effect on listeners / business |
|---|---|---|
| Valkey: caps | Fail open: serve without caps, and alert | Ads still play; frequency caps are skipped |
| Valkey: leases | Fail closed for paid line items once their current lease expires; keep serving house ads | Ads still play; paid delivery stops until Valkey is back |
| DSP slow or failing | Circuit breaker per DSP; skip it until a probe succeeds | None for listeners; less auction pressure from that DSP |
| MinIO / snapshot | Keep serving the last loaded snapshot; alert when it's older than 5 min | None for listeners; campaign changes wait |
| Kafka (from `tracker`) | Reply 503 so the client or SSAI retries; dedupe absorbs the duplicates | Ads still play; reports and pacing lag |
| Postgres | Control-plane writes fail with an error; the hot path keeps serving from the loaded snapshot | None for listeners; campaign changes wait |
| ClickHouse | `pacing-controller` keeps the last throttles; reports return an error; the billing close retries later | None for listeners; reports and pacing input lag, and nothing is lost because Kafka retains the events |

## Infrastructure (Docker Compose)

| Service | Role | Profile | First needed by |
|---|---|---|---|
| **Postgres** (pgvector image) | Control plane source of truth; outbox; job table. Embeddings for RAG are Later | `core` | R0.3 |
| **Valkey** | Spend, leases, throttles, frequency caps, snapshot pointer. Single node in dev, Cluster in prod | `core` | R0.5 |
| **Redpanda** + Redpanda Console | Kafka API in a single binary with a built-in schema registry | `core` | R0.2 |
| **ClickHouse** | Event analytics: raw → materialized views → rollups (moving old data to MinIO by TTL is Later) | `core` | R0.5 |
| **MinIO** | S3 API storage for snapshots, creatives, renditions and CDN logs | `core` | R0.5 |
| **SigNoz** (community build) | Traces, metrics, logs and exceptions over OTLP, with its own ClickHouse; an MCP server for coding agents ([ADR 0012](docs/adr/0012-signoz-for-observability.md), [Observability](#observability)) | `obs` | R0.7 |
| **LiteLLM** or **Ollama** | LLM gateway with model routing and spend caps; Ollama for offline dev | `ai` | R5.2 |
| **Caddy** + sample HLS stream | Serves a test "radio station" for `ssai-stitcher` | `stream` | R4.2 |

An entry needs only the profiles first needed at or before it; most need only `core`. `bun run infra:up` starts `core`; to add another profile, pass `--profile <name>` to the same Compose command ([package.json](package.json) scripts, [docs/development.md](docs/development.md)).

Two things were deliberately left out:
- **Redpanda Connect:** the outbox is polled by `snapshot-builder` with `FOR UPDATE SKIP LOCKED`.
- **Temporal:** onboarding workflows use a Postgres job table, with Inngest as the alternative. Revisit Temporal only if M5 workflows outgrow it.

### Kafka topics

Topic names and keys live in `packages/events` (R0.6). **Defined in** is the roadmap entry that first produces the topic.

| Topic | Key | Producer | Consumers | Defined in | Notes |
|---|---|---|---|---|---|
| `beacons.raw` | `event_id` | `tracker`, `log-ingest` | `stream-workers` | R1.7 | Same event lands on the same partition, so dedupe is local |
| `beacons.clean` | `event_id` | `stream-workers` | ClickHouse | R1.8 | Not keyed by line item, so large campaigns don't overload one partition |
| `auctions` | `request_id` | `rtb-gateway` | ClickHouse | R3.3 | Every winning bid; 1–5% of losing bids |
| `dlq.<topic>` | original key | any consumer | ops, replay tooling | R1.8 | |

Snapshots don't go through Kafka. They're files in MinIO, which avoids Kafka's 1 MB message limit and lets a new instance load the current version directly.

## Key flows

### 1. Control plane → hot path

1. `campaign-api` writes the change and an outbox row in one Postgres transaction.
2. `snapshot-builder` polls the outbox, collects changes for 5–10 s and builds the full decision index. It writes the index to `snapshots/v{N}` in MinIO and sets `snapshot:latest = N` in Valkey, with a pub/sub notification.
3. `ad-server` downloads the new version and parses it off the main thread in a Bun `Worker`, then swaps it in. Instances add random jitter so they don't all reload at once.
4. A new instance loads the latest snapshot before it reports ready. Rollback means pointing `snapshot:latest` at an older version.

```mermaid
sequenceDiagram
  participant C as campaign-api
  participant PG as Postgres
  participant SB as snapshot-builder
  participant M as MinIO
  participant V as Valkey
  participant A as ad-server
  C->>PG: change + outbox row, one transaction
  SB->>PG: poll outbox (FOR UPDATE SKIP LOCKED)
  Note over SB: collect changes for 5–10 s, build the full index
  SB->>M: put snapshots/v{N}
  SB->>V: set snapshot:latest = N, publish
  SB->>PG: mark outbox rows done
  V-->>A: pub/sub notification
  Note over A: random jitter
  A->>M: get snapshots/v{N}
  Note over A: parse in a Worker, then swap
```

### 2. Ad request

1. A player or `ssai-stitcher` calls `GET /vast?zone=…&…`. `ad-server` sets the deadline and resolves the `listener_id`.
2. `packages/decisioning` filters candidates by targeting, eligibility and competitive separation, then applies the cached pacing throttle.
3. One pipelined Valkey call reads the frequency caps for the remaining candidates. Budget comes from the local lease; the server goes to Valkey only when it needs a new lease.
4. If RTB applies (see [Decision priority](#decision-priority)), the server calls `rtb-gateway` with the remaining deadline. The gateway:
   - keeps persistent connections (keep-alive) to each DSP
   - applies a request-rate limit and a circuit breaker per DSP
   - drops replies that arrive late.
5. It returns VAST 4.x. Every tracking URL carries a signed token with the `event_id`, its issue time and a maximum age. For RTB wins the token also carries the DSP's `burl`; the player never fires `burl` itself.

```mermaid
sequenceDiagram
  participant P as player or ssai-stitcher
  participant A as ad-server
  participant V as Valkey
  participant R as rtb-gateway
  participant D as DSPs
  P->>A: GET /vast?zone=…
  Note over A: set deadline (tmax, default 250 ms, or x-deadline-ms), resolve listener_id
  Note over A: decisioning on the in-memory index, cached throttle
  A->>V: MGET fc:{listener}:… (one pipelined call)
  V-->>A: cap counts
  opt local lease used up or expired
    A->>V: lease Lua script
    V-->>A: lease granted or refused
  end
  Note over A: reserve the price from the local lease
  opt no direct ad wins, or the zone allows competition
    A->>R: OpenRTB, x-deadline-ms = remaining − safety margin
    R->>D: bid requests in parallel, with tmax
    D-->>R: bids (late replies dropped)
    R-->>A: winner or no bid
  end
  A-->>P: VAST 4.x, tracking URLs with a signed token
```

### Decision priority

The default order, confirmed in the R1.5 and R3.1 plans:
1. **Direct-sold:** eligible direct line items first.
2. **Programmatic:** deals, then the open auction, through `rtb-gateway`. `ad-server` calls it when no direct ad wins, or when the zone allows competition.
3. **House ads** last. They also serve when leases fail closed ([failure policy](#failure-policy)).

### 3. Events

1. **Client beacons:** `tracker` validates the signature, produces with `acks=all` and replies 204 only after the ack.
2. **SSAI:** `ssai-stitcher` fires beacons for the listener, passing the listener's IP and user agent (`X-Forwarded-For` and the IAB headers). Otherwise every impression looks like invalid traffic from one server. `tracker` trusts these headers only from SSAI callers listed in its config; from anyone else they are ignored (R4.3).
3. **Podcasts:** `log-ingest` reads CDN download logs and applies IAB Podcast Measurement 2.x rules (byte-range thresholds, filtering out bots and repeat downloads). It emits impressions into `beacons.raw`. How a download maps to a line item and an `event_id` is decided by the R4.4 ADR.
4. `stream-workers` process each event:
   - Dedupe on `(event_id, beacon_type)` within a bounded in-memory window per partition.
   - Filter invalid traffic (GIVT).
   - Write the event to `beacons.clean`; bad records go to `dlq.*`.
5. On each clean impression, `stream-workers` update the counters:
   - add to spend and increment frequency caps in memory, flushing to Valkey every second
   - fire the DSP's `burl` (billing notice) for RTB wins, with retries.

   The billing notice is sent when the impression happens, never when the auction is won.
6. ClickHouse ingests `beacons.clean` through its Kafka table engine, which delivers at least once. `ReplacingMergeTree` over the sort key in [Data](#data) is a storage backstop only; billing recomputes from raw events ([ADR 0009](docs/adr/0009-billing-from-deduplicated-events.md)).

```mermaid
sequenceDiagram
  participant P as player or ssai-stitcher
  participant T as tracker
  participant K as Kafka
  participant W as stream-workers
  participant V as Valkey
  participant D as DSPs
  participant CH as ClickHouse
  P->>T: beacon URL with signed token
  Note over T: verify signature and maximum age
  T->>K: produce beacons.raw (acks=all)
  alt ack received
    T-->>P: 204
  else Kafka down
    T-->>P: 503, client or SSAI retries
  end
  K->>W: beacons.raw
  Note over W: dedupe window, GIVT filter
  W->>K: beacons.clean (bad records to dlq.*)
  W->>V: HINCRBY spend, increment caps (flush every 1 s)
  W->>D: burl for RTB wins, with retries
  K->>CH: Kafka engine, at least once
```

### 4. Pacing and billing

- `pacing-controller` runs every 30–60 s.
  - It compares spend so far with the plan for each line item, in its campaign's time zone and day-parts.
  - It nudges the throttle probability up or down with a simple proportional controller (a PI controller if needed).
  - The math lives in `packages/pacing`, so it can be tested.
- `billing` runs once a day per account time zone. It closes the previous day from reconciled ClickHouse data (recomputed from deduplicated clean events, see [Data](#data)) into an append-only Postgres ledger. It never bills from live rollups.

### 5. Data onboarding (the GenAI part)

1. A new source comes in through a connector, and its sample data is profiled.
2. An LLM proposes a mapping to the canonical schema in `packages/schema`.
3. Deterministic validators (types, ranges, referential checks) and evals score the proposal.
4. A person approves or edits the mapping, which is versioned in a mapping registry.
5. A job in the Postgres job table backfills history and turns on live sync. Where the synced records land is decided in R5.4; they never feed spend, caps or billing.

GenAI stays in the control plane and never touches the hot path.

### 6. Creative upload and renditions

1. A client (the console or an API caller) uploads creative audio to `campaign-api`, which stores the source file in MinIO and inserts the creative row and a transcode job in one Postgres transaction.
2. `media-worker` claims the job, transcodes with ffmpeg, normalizes loudness to [EBU R128](docs/domain/standards.md#ebu-r128) and writes the rendition files to MinIO.
3. `media-worker` reports the finished renditions to `campaign-api` over a `packages/api` route. `campaign-api` writes the rendition rows and an outbox row in one transaction, so they reach the snapshot through [flow 1](#1-control-plane--hot-path).
4. Failures follow the job table's rules ([ADR 0004](docs/adr/0004-postgres-outbox-and-job-table.md)): a failed transcode is retried with backoff and ends in the dead state; if `campaign-api` is down when `media-worker` reports, the job is not marked done and is retried after its visibility timeout.

```mermaid
sequenceDiagram
  participant U as console or API client
  participant C as campaign-api
  participant M as MinIO
  participant PG as Postgres
  participant MW as media-worker
  U->>C: upload creative audio
  C->>M: put source file
  C->>PG: creative row + transcode job, one transaction
  MW->>PG: claim job (FOR UPDATE SKIP LOCKED)
  MW->>M: get source file
  Note over MW: ffmpeg transcode, EBU R128 loudness
  MW->>M: put rendition files
  MW->>C: report renditions (packages/api route)
  C->>PG: rendition rows + outbox row, one transaction
  MW->>PG: mark job done
  Note over PG: outbox → snapshot-builder → ad-server (flow 1)
```

## Data

- **Money.** Integer micros everywhere: `Micros` in `packages/schema`, CPM prices as `cpmMicros`, floors as `floorCpmMicros`, spend counters and the ledger. OpenRTB float prices are converted at the `rtb-gateway` boundary. Each account has one currency and there is no conversion ([ADR 0010](docs/adr/0010-money-as-integer-micros.md)).
- **ClickHouse layout.**
  - Raw events (fed from `beacons.clean`): partitioned by the UTC day of the token's issue time, ordered by `(tenant, line_item, event_id, beacon_type)` so retries collapse, kept 30–90 days (moving old data to MinIO by TTL is Later). `tenant` is the advertiser account ([Domain model](#domain-model)).
  - Rollups: hourly and daily materialized views, kept forever.
  - Rollups are updated on insert, before `ReplacingMergeTree` merges duplicates, so they can briefly overcount late duplicates. That's fine for reports. Billing instead recomputes each closed day from the raw events, grouped by `(event_id, beacon_type)`; that result is the reconciled rollup ([ADR 0009](docs/adr/0009-billing-from-deduplicated-events.md)).
- **Billing day.**
  - Default, confirmed in R2.5's plan: an event belongs to the billing day of its token's issue time, converted to the account's time zone. The beacon's arrival time doesn't matter.
  - A local day spans at most two UTC partitions, so a close scans at most two.
  - The day closes at the account's local midnight plus a grace period no shorter than the token's maximum age. After that no new beacon for the day can pass the token check.
  - Later corrections, such as a dead-letter replay, never edit a closed day. They become adjustment entries on a later day.
  - Podcast events carry no token; their billing day is decided by the R4.4 ADR.

```mermaid
timeline
  title Billing day D for one account (account time zone)
  Day D, local midnight to midnight : tokens issued now bill to day D
  Grace period, at least the token max age : beacons for day D still arrive
  Close : billing recomputes day D from raw events : appends ledger entries
  Later days : late corrections become adjustment entries
```

- **One schema format (target).** Zod in `packages/schema` is the single source. JSON Schema is generated from it for the schema registry, and the Hono routers in `packages/api` validate with the same Zod schemas. Move only `beacons.*` to Protobuf if throughput demands it.

## Observability

Every app exports traces, metrics and logs over OTLP to SigNoz in the `obs` profile
([ADR 0012](docs/adr/0012-signoz-for-observability.md)). `packages/obs` owns all of it, so apps
create spans but never configure exporters (R0.7). How to read the data, for people and agents:
[docs/observability.md](docs/observability.md).

- **Setup.** OTel JS SDK 3.x composed by hand: tracer, meter and logger providers with batch
  processors and OTLP/HTTP protobuf exporters to `OTEL_EXPORTER_OTLP_ENDPOINT`; an
  `AsyncLocalStorage` context manager; W3C trace-context propagation. Baggage is not propagated: the public ingress apps ignore an
  inbound `baggage` header, and calls to DSPs carry only `traceparent` and `x-deadline-ms`. No `sdk-node` and
  no auto-instrumentation: on Bun they produce no spans for `fetch`, `Bun.serve`, `Bun.sql` or
  `Bun.redis`.
- **Resource.** `service.name` (the app), `service.version`, `deployment.environment.name` and the
  older `deployment.environment`, which SigNoz's UI still filters on.
- **Spans.**
  - One SERVER span per request from `@hono/otel` in `createService()`, named by route pattern
    (`GET /vast`), never by raw path. `createService()` passes `getUrlFull` so `url.full` has no
    query string (the tracker's token and `/vast` listener parameters live there), and leaves
    request and response header capture off.
  - CLIENT spans for every outbound call, carrying `traceparent` and `x-deadline-ms`: DSP bids,
    service-to-service HTTP.
  - PRODUCER and CONSUMER spans for Kafka, with the trace context in message headers, so a beacon's
    trace continues into `stream-workers`.
  - Internal spans for Valkey scripts, Postgres and ClickHouse queries, snapshot loads and decision
    steps worth timing (candidate filtering, auction).
  - No listener identifiers, IPs, device IDs or tokens in anything exported: span attributes, span
    events (exception messages included), log bodies and attributes, or baggage. `packages/obs`
    redacts known keys (`tk`, listener ID, IP, IFA) before export.
- **Errors.** A failed span records the exception (`exception.type`, `exception.message`,
  `exception.stacktrace`) and sets status ERROR, once, where the error is handled. SigNoz's
  Exceptions view reads these span events. 4xx responses are not errors; 5xx and thrown errors are.
- **Logs.** The logger writes JSON to stdout and emits each record through the OTel logs API, with
  `trace_id` and `span_id` taken from the active span, so SigNoz links logs and traces.
- **Metrics.** `http.server.request.duration` per route from `@hono/otel`, plus a histogram for each
  row of [Latency budgets](#latency-budgets) and the counters the failure policy alerts on. Alert
  rules live in SigNoz; R0.7 adds the first one as the pattern.
- **Sampling.** Parent-based, with a trace-ID ratio at the root: `always_on` locally and about 1%
  elsewhere (`OTEL_TRACES_SAMPLER`, `OTEL_TRACES_SAMPLER_ARG`, parsed by `packages/obs`). Internal
  callers can force a trace with a sampled `traceparent`. The public ingress apps (`ad-server`,
  `rtb-gateway`, `tracker`) re-apply the ratio to remote parents unless
  `OBS_TRUST_INBOUND_TRACEPARENT=1`, so outside clients can't raise the sampling rate.
- **Hot path.** Export never blocks a request: bounded batch queues, dropped telemetry when the
  collector is down (one rate-limited warning), and `forceFlush` only at shutdown. Constitution I
  allows this because export happens in the background.
- **Tests** run with `OTEL_SDK_DISABLED=true`, a no-op SDK, unless the test checks telemetry itself
  with an in-memory exporter.

## Scaling and bottlenecks

| Where | Risk | Mitigation |
|---|---|---|
| `ad-server` | CPU and garbage-collection pauses at high request rates | Stateless, so scale horizontally. Keep allocations low and the index prebuilt. First candidate to port to Go, Rust or Java |
| Snapshot reloads | Latency spikes during rebuild | Prebuilt index, parsed in a `Worker`, jittered reloads |
| Valkey | Hot budget keys; single point of failure for caps | Leases (traffic scales with instances, not requests); Cluster with listener hash tags; failure policy above |
| `rtb-gateway` | Connection setup per request; slow DSPs | Keep-alive pools, rate limit and circuit breaker per DSP, deadline propagation |
| Kafka partitions | One large campaign overloads one partition | Key by `event_id`, never by line item |
| `auctions` volume | Bid logs outgrow impressions | Sampling (see [Kafka topics](#kafka-topics)) |
| Tracing | Cost of tracing every ad request | Sampled traces, configured in `packages/obs` (R0.7, [Observability](#observability)); metrics on every request |

## Bun notes

- Every backend service is a Hono app served with `Bun.serve({ fetch: app.fetch })`, through `createService()` and `serve()` in `packages/obs`. The console is the exception: it uses `Bun.serve({ routes })` so the HTML import (`/*`) is bundled by Bun's dev server, and forwards `/api/*`, `/healthz` and `/readyz` to its Hono app's `fetch`. Both keep the `CLAUDE.md` rule to use `Bun.serve`, not `express`.
- The console is bundled with Bun HTML imports, per `CLAUDE.md`: no Vite, even though Better-T-Stack's template uses it. It uses code-based TanStack routes and runs with HMR off for now.
- `Bun.sql` for Postgres (under Drizzle) and `Bun.redis` for Valkey. No `pg` or `ioredis`, per `CLAUDE.md`.
- `bun test` everywhere. The pure packages should test in milliseconds.
- Each app's `build` script compiles one binary into `apps/*/dist` with `bun build --compile`; distroless images are [Later](ROADMAP.md#later).
- Bun `Worker` threads handle CPU-heavy work off the request loop, such as parsing snapshots.
- Bun's isolated linker shows each workspace only the dependencies it declares, so every app and package lists what it imports (from the catalog or `workspace:*`) instead of relying on hoisting.
- Open risks (Hono 5, TanStack Router without Vite and the HMR crash, the isolated linker, the Kafka client, Valkey Cluster, Bun GC): [capabilities.md](docs/capabilities.md#open-risks).

## Milestones

Order, scope and status of work: [ROADMAP.md](ROADMAP.md).
