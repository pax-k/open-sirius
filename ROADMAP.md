# Roadmap

The order in which open-sirius goes from mocks to a working platform. Each entry is one Spec Kit
feature: small enough to run through `/speckit-specify` → `/speckit-plan` → `/speckit-tasks` →
`/speckit-analyze` → `/speckit-implement` → `/speckit-converge` in one cycle, and testable on its
own.

- **Design:** [ARCHITECTURE.md](ARCHITECTURE.md) and the [ADRs](docs/adr/README.md). Entries
  point at sections there; they don't repeat them.
- **Rules every spec is checked against:** [the constitution](.specify/memory/constitution.md).
- **Why we work this way:** [ADR 0008](docs/adr/0008-spec-driven-development.md).
- **This file:** what gets built, in what order, and where each spec lives.

## How to use it

1. Pick the next entry whose dependencies are all `done`.
2. Run `/speckit-specify` with the entry's ID, intent and scope, for example:
   `R1.7: Beacon intake. tracker verifies the signed token …`. The spec's **Input** line then
   names its entry.
3. Fill in the entry's **Spec** column with the spec folder (`specs/NNN-short-name/`) and set
   **Status** to `in-progress`.
4. Set it to `done` when `/speckit-converge` finds nothing left and the entry's own success
   criteria pass.

**IDs:** `Rn.m` is entry *m* of milestone M*n*. `R0` is foundations: it has no milestone and no
acceptance entry, and is done when all its entries are done. A milestone is done when all its
entries are done; its acceptance entry depends, directly or through other entries, on every other
entry in the milestone, so it comes last.

**Mock markers:** code that is still dummy carries `// MOCK(Rx.y): …`, naming the entry that
replaces it, or `MOCK(Later)` for work under [Later](#later). `grep -rn "MOCK(R1.7" apps packages` lists what an entry must remove, and
`/speckit-converge` checks that none are left.

## Dependency graph

Generated from the tables below by `bun run roadmap:graph`; don't edit it by hand.

<!-- roadmap-graph:start -->
```mermaid
flowchart LR
  subgraph R0["R0 Foundations"]
    direction TB
    R0_1["R0.1 Test and CI harness"]:::planned
    R0_2["R0.2 Kafka client under Bun"]:::planned
    R0_3["R0.3 Postgres foundation"]:::planned
    R0_4["R0.4 Job table"]:::planned
    R0_5["R0.5 Store clients and readiness"]:::planned
    R0_6["R0.6 Event schemas and tracking token"]:::planned
    R0_7["R0.7 Observability baseline"]:::planned
    R0_8["R0.8 Control-plane sign-in"]:::planned
  end
  subgraph R1["M1 Direct-sold loop"]
    direction TB
    R1_1["R1.1 Inventory and campaign model"]:::planned
    R1_2["R1.2 Console campaign management"]:::planned
    R1_3["R1.3 Snapshot build and publish"]:::planned
    R1_4["R1.4 Snapshot load and readiness"]:::planned
    R1_5["R1.5 Direct-sold selection"]:::planned
    R1_6["R1.6 Geography and device targeting"]:::planned
    R1_7["R1.7 Beacon intake"]:::planned
    R1_8["R1.8 Clean event stream"]:::planned
    R1_9["R1.9 Delivery report"]:::planned
    R1_10["R1.10 M1 acceptance"]:::planned
  end
  subgraph R2["M2 Delivery control"]
    direction TB
    R2_1["R2.1 Consent and listener identity"]:::planned
    R2_2["R2.2 Spend and frequency-cap counters"]:::planned
    R2_3["R2.3 Pacing controller"]:::planned
    R2_4["R2.4 Budget leases"]:::planned
    R2_5["R2.5 Daily billing close"]:::planned
    R2_6["R2.6 Pacing and revenue reports"]:::planned
    R2_7["R2.7 M2 acceptance under load"]:::planned
  end
  subgraph R3["M3 Programmatic"]
    direction TB
    R3_1["R3.1 Bid fan-out with deadlines"]:::planned
    R3_2["R3.2 Winning ad delivery"]:::planned
    R3_3["R3.3 Deals and floors"]:::planned
    R3_4["R3.4 Billing notices"]:::planned
    R3_5["R3.5 Supply transparency"]:::planned
    R3_6["R3.6 M3 acceptance"]:::planned
  end
  subgraph R4["M4 Audio delivery"]
    direction TB
    R4_1["R4.1 Creative upload and renditions"]:::planned
    R4_2["R4.2 SSAI stitching"]:::planned
    R4_3["R4.3 SSAI beacons and invalid traffic"]:::planned
    R4_4["R4.4 Podcast log measurement"]:::planned
    R4_5["R4.5 M4 acceptance"]:::planned
  end
  subgraph R5["M5 Onboarding with AI"]
    direction TB
    R5_1["R5.1 Connectors and profiling"]:::planned
    R5_2["R5.2 AI client and evals"]:::planned
    R5_3["R5.3 Proposed mappings with review"]:::planned
    R5_4["R5.4 Backfill and live sync"]:::planned
    R5_5["R5.5 M5 acceptance"]:::planned
  end
  subgraph R6["M6 Forecasting and guaranteed sales"]
    direction TB
    R6_1["R6.1 Inventory forecast"]:::planned
    R6_2["R6.2 Forecasts in the console"]:::planned
    R6_3["R6.3 Reservations and guaranteed line items"]:::planned
    R6_4["R6.4 Predictive pacing"]:::planned
    R6_5["R6.5 Programmatic guaranteed"]:::planned
    R6_6["R6.6 M6 acceptance"]:::planned
  end
  subgraph R7["M7 Podcast monetization"]
    direction TB
    R7_1["R7.1 Podcast catalog and ad markers"]:::planned
    R7_2["R7.2 Download-time ad insertion"]:::planned
    R7_3["R7.3 Episode targeting and forecasting"]:::planned
    R7_4["R7.4 Host-read ads"]:::planned
    R7_5["R7.5 Podcast listener signals"]:::planned
    R7_6["R7.6 Podcast hosting"]:::planned
    R7_7["R7.7 M7 acceptance"]:::planned
  end
  subgraph R8["M8 Formats and creative"]
    direction TB
    R8_1["R8.1 Creative review and ad quality"]:::planned
    R8_2["R8.2 Companion display"]:::planned
    R8_3["R8.3 Ad pods and sequencing"]:::planned
    R8_4["R8.4 Dynamic creative"]:::planned
    R8_5["R8.5 Synthetic voice creatives"]:::planned
    R8_6["R8.6 Voice replicas with talent approval"]:::planned
    R8_7["R8.7 Video and rewarded formats"]:::planned
    R8_8["R8.8 M8 acceptance"]:::planned
  end
  subgraph R9["M9 Data, identity and measurement"]
    direction TB
    R9_1["R9.1 Universal IDs"]:::planned
    R9_2["R9.2 Audience segments"]:::planned
    R9_3["R9.3 Contextual and brand suitability"]:::planned
    R9_4["R9.4 Content and environment targeting"]:::planned
    R9_5["R9.5 Rate-based SIVT"]:::planned
    R9_6["R9.6 Open Measurement and verification"]:::planned
    R9_7["R9.7 Conversion attribution"]:::planned
    R9_8["R9.8 Partner measurement and clean rooms"]:::planned
    R9_9["R9.9 Exposure retargeting"]:::planned
    R9_10["R9.10 Privacy operations"]:::planned
    R9_11["R9.11 M9 acceptance"]:::planned
  end
  subgraph R10["M10 Publisher reach"]
    direction TB
    R10_1["R10.1 Web player SDK"]:::planned
    R10_2["R10.2 Mobile SDKs"]:::planned
    R10_3["R10.3 SDK device signals"]:::planned
    R10_4["R10.4 Interactive ads"]:::planned
    R10_5["R10.5 More stream protocols"]:::planned
    R10_6["R10.6 Multi-region"]:::planned
    R10_7["R10.7 M10 acceptance"]:::planned
  end
  subgraph R11["M11 Yield, money and enterprise"]
    direction TB
    R11_1["R11.1 Floor and yield optimization"]:::planned
    R11_2["R11.2 Buyer packages and data controls"]:::planned
    R11_3["R11.3 DSP integrations"]:::planned
    R11_4["R11.4 Invoicing and multi-currency"]:::planned
    R11_5["R11.5 Scheduled reports"]:::planned
    R11_6["R11.6 Self-serve creative builder"]:::planned
    R11_7["R11.7 Enterprise access"]:::planned
    R11_8["R11.8 M11 acceptance"]:::planned
  end
  R0_1 --> R0_2
  R0_1 --> R0_3
  R0_3 --> R0_4
  R0_3 --> R0_5
  R0_2 --> R0_6
  R0_1 --> R0_7
  R0_3 --> R0_8
  R0_3 --> R1_1
  R0_6 --> R1_1
  R0_8 --> R1_1
  R1_1 --> R1_2
  R1_1 --> R1_3
  R0_5 --> R1_3
  R1_3 --> R1_4
  R0_7 --> R1_4
  R1_4 --> R1_5
  R0_6 --> R1_5
  R1_5 --> R1_6
  R0_2 --> R1_7
  R0_6 --> R1_7
  R0_7 --> R1_7
  R1_7 --> R1_8
  R1_8 --> R1_9
  R0_5 --> R1_9
  R1_2 --> R1_10
  R1_6 --> R1_10
  R1_9 --> R1_10
  R1_5 --> R2_1
  R1_8 --> R2_2
  R2_1 --> R2_2
  R2_2 --> R2_3
  R1_9 --> R2_3
  R2_3 --> R2_4
  R1_9 --> R2_5
  R1_1 --> R2_5
  R0_4 --> R2_5
  R2_3 --> R2_6
  R2_5 --> R2_6
  R2_4 --> R2_7
  R2_6 --> R2_7
  R1_5 --> R3_1
  R2_1 --> R3_1
  R3_1 --> R3_2
  R3_2 --> R3_3
  R1_3 --> R3_3
  R3_2 --> R3_4
  R1_8 --> R3_4
  R3_1 --> R3_5
  R3_3 --> R3_6
  R3_4 --> R3_6
  R3_5 --> R3_6
  R0_4 --> R4_1
  R1_1 --> R4_1
  R1_3 --> R4_1
  R1_5 --> R4_2
  R4_1 --> R4_2
  R4_2 --> R4_3
  R1_8 --> R4_3
  R1_8 --> R4_4
  R0_5 --> R4_4
  R4_3 --> R4_5
  R4_4 --> R4_5
  R0_3 --> R5_1
  R0_6 --> R5_1
  R5_1 --> R5_2
  R5_2 --> R5_3
  R5_3 --> R5_4
  R0_2 --> R5_4
  R0_4 --> R5_4
  R5_4 --> R5_5
  R1_9 --> R6_1
  R2_3 --> R6_1
  R6_1 --> R6_2
  R1_2 --> R6_2
  R6_1 --> R6_3
  R2_4 --> R6_3
  R6_1 --> R6_4
  R2_3 --> R6_4
  R6_3 --> R6_5
  R3_3 --> R6_5
  R6_2 --> R6_6
  R6_4 --> R6_6
  R6_5 --> R6_6
  R1_1 --> R7_1
  R4_4 --> R7_1
  R7_1 --> R7_2
  R4_1 --> R7_2
  R1_5 --> R7_2
  R7_1 --> R7_3
  R6_1 --> R7_3
  R7_2 --> R7_4
  R8_1 --> R7_4
  R7_2 --> R7_5
  R2_1 --> R7_5
  R7_1 --> R7_6
  R7_3 --> R7_7
  R7_4 --> R7_7
  R7_5 --> R7_7
  R7_6 --> R7_7
  R1_2 --> R8_1
  R4_1 --> R8_1
  R1_5 --> R8_2
  R4_1 --> R8_2
  R1_5 --> R8_3
  R4_2 --> R8_3
  R1_6 --> R8_4
  R8_1 --> R8_4
  R5_2 --> R8_5
  R8_4 --> R8_5
  R8_5 --> R8_6
  R8_2 --> R8_7
  R7_2 --> R8_7
  R8_3 --> R8_8
  R8_6 --> R8_8
  R8_7 --> R8_8
  R2_1 --> R9_1
  R3_1 --> R9_1
  R5_4 --> R9_2
  R1_6 --> R9_2
  R5_2 --> R9_3
  R7_1 --> R9_3
  R1_3 --> R9_3
  R9_3 --> R9_4
  R8_4 --> R9_4
  R1_8 --> R9_5
  R1_5 --> R9_6
  R1_8 --> R9_7
  R2_1 --> R9_7
  R1_9 --> R9_8
  R9_1 --> R9_8
  R9_1 --> R9_9
  R9_2 --> R9_9
  R2_1 --> R9_10
  R9_4 --> R9_11
  R9_5 --> R9_11
  R9_6 --> R9_11
  R9_7 --> R9_11
  R9_8 --> R9_11
  R9_9 --> R9_11
  R9_10 --> R9_11
  R1_7 --> R10_1
  R2_1 --> R10_1
  R10_1 --> R10_2
  R10_2 --> R10_3
  R10_2 --> R10_4
  R8_2 --> R10_4
  R4_2 --> R10_5
  R2_7 --> R10_6
  R3_6 --> R10_6
  R10_3 --> R10_7
  R10_4 --> R10_7
  R10_5 --> R10_7
  R10_6 --> R10_7
  R3_3 --> R11_1
  R6_1 --> R11_1
  R3_5 --> R11_2
  R3_6 --> R11_3
  R2_5 --> R11_4
  R2_6 --> R11_5
  R8_5 --> R11_6
  R8_2 --> R11_6
  R0_8 --> R11_7
  R11_1 --> R11_8
  R11_2 --> R11_8
  R11_3 --> R11_8
  R11_4 --> R11_8
  R11_5 --> R11_8
  R11_6 --> R11_8
  R11_7 --> R11_8
  classDef planned fill:#f4f4f5,stroke:#a1a1aa,color:#18181b
  classDef inprogress fill:#fef3c7,stroke:#d97706,color:#18181b
  classDef done fill:#dcfce7,stroke:#16a34a,color:#18181b
```
<!-- roadmap-graph:end -->

IDs are permanent once a spec references them. If scope moves, edit the entry and its spec; never
renumber. New work gets the next free ID in its milestone, or goes under [Later](#later).

**Status:** `planned` · `in-progress` · `done`

## R0: Foundations

The test harness first, then real infrastructure clients behind the mocks, with the biggest
technical risk (Kafka under Bun) early.

| ID | Feature | Intent | In scope / deferred | Depends on | Status | Spec |
|---|---|---|---|---|---|---|
| R0.1 | Test and CI harness | Every later feature can run the constitution's gates | In: `bunfig.toml` excluding `*.integration.test.ts` from `bun test`, `bun run test:integration`, the golden-fixture harness with VAST fixtures from today's `packages/vast` output (OpenRTB goldens come with R3.1), a seed integration test that checks each `core` service is reachable, pinned Compose image tags and healthchecks for `redpanda`, `clickhouse` and `minio`, CI (GitHub Actions unless decided otherwise) running typecheck, unit and integration tests, `roadmap:graph --check` and a clean-install check for the isolated linker. Before it: the git repository and first commit (manual) | — | planned | — |
| R0.2 | Kafka client under Bun | Prove produce/consume with `acks=all` against Redpanda from Bun, and pick the client | In: `@confluentinc/kafka-javascript` spike, Pandaproxy fallback, producer/consumer wrapper in `packages/events` (`InMemoryBus` moves to its `testing` export), an ADR if Pandaproxy wins. Deferred: topics (`beacons.raw` R1.7, `beacons.clean` and `dlq.*` R1.8, `auctions` R3.3) | R0.1 | planned | — |
| R0.3 | Postgres foundation | One way to reach and migrate Postgres | In: Drizzle over `Bun.sql` in `packages/db`, migrations, the outbox table and its `SKIP LOCKED` poller (`InMemoryOutbox` moves to the `testing` export) | R0.1 | planned | — |
| R0.4 | Job table | Durable background work with retries | In: job table in `packages/db` with attempts, backoff, visibility timeout and a dead state ([ADR 0004](docs/adr/0004-postgres-outbox-and-job-table.md)), `InMemoryJobQueue` moved to the `testing` export; used later by R2.5, R4.1 and R5.4 | R0.3 | planned | — |
| R0.5 | Store clients and readiness | Each app talks to its real stores and reports ready only when it can | In: `Bun.redis` for Valkey, ClickHouse over HTTP with migrations in `infra/clickhouse/`, MinIO through Bun's S3 client, real `/readyz` checks per app, the console's live service list (replaces the `/api/services` mock). Deferred: Valkey Cluster (R10.6) | R0.3 | planned | — |
| R0.6 | Event schemas and tracking token | One source for event shapes and the signed token | In: event payloads in `packages/schema` (Zod), JSON Schema export to the Redpanda registry, `packages/api` inputs moved onto it; topic names and keys in `packages/events`; the token format there with `event_id`, issue time and maximum age; the beacon URL parameters (`b`, `tk`) in `packages/schema` | R0.2 | planned | — |
| R0.7 | Observability baseline | Measure latency budgets, see errors, and let agents trace their changes | In: OpenTelemetry (SDK 3.x) in `packages/obs` per [ARCHITECTURE.md: Observability](ARCHITECTURE.md#observability): background OTLP export to SigNoz in the `obs` profile, `@hono/otel` server spans, `withSpan()` and a traced `fetch` with `traceparent` and `x-deadline-ms`, Kafka header propagation helpers, exceptions on spans, logs with `trace_id`, sampling (`always_on` locally, ~1% elsewhere, forced sampling only from trusted callers), latency histograms per budget row, one SigNoz alert rule as the pattern, `OTEL_SDK_DISABLED` for tests, `scripts/signoz.ts` checked against a live SigNoz. Per [ADR 0012](docs/adr/0012-signoz-for-observability.md) | R0.1 | planned | — |
| R0.8 | Control-plane sign-in | Real users and tenants on every control-plane write | In: Better Auth in `packages/auth` (Drizzle adapter, factory taking its database), the handler at `/api/auth/*` in `console`, auth tables in the R0.3 migrations, email and password sign-in, organizations as advertiser accounts, roles `admin`, `ad-ops` and `advertiser`, a console sign-in page (shadcn/ui), a read-only session check (`disableSessionRefresh`, read-only credentials) as Hono middleware that `campaign-api`, `reporting-api` and `onboarding` use instead of the dev token, the console proxy to those services forwarding the cookie, an in-memory test double in the `testing` export. Deferred: SSO/OIDC and service-to-service auth (R11.7). Per [ADR 0011](docs/adr/0011-better-auth-for-control-plane.md) | R0.3 | planned | — |

## M1: Direct-sold loop

**Done when:** a simulated listener gets VAST, fires beacons, and the impression shows up in a
report; a campaign change is live in under 30 s
([flows 1–3](ARCHITECTURE.md#key-flows)).

Budgets are not enforced until R2.4, so M1 serves house and unbudgeted line items.

| ID | Feature | Intent | In scope / deferred | Depends on | Status | Spec |
|---|---|---|---|---|---|---|
| R1.1 | Inventory and campaign model | Ad ops describe what they sell and what runs on it | In: `campaign-api` on Postgres for publishers, zones, advertisers (the billing account, with a time zone), campaigns (time zone and day-parts, inherited by their line items), line items (budget and flight stored but not yet enforced; house line items), creatives pointing at audio already in MinIO; outbox row in the same transaction; `InMemoryCampaignStore` moves to the `testing` export and `campaign-api` stops importing it. Deferred: deals and floors (R3.3), creative upload (R4.1) | R0.3, R0.6, R0.8 | planned | — |
| R1.2 | Console campaign management | Manage R1.1's entities from the console | In: Campaigns pages on Hono RPC + TanStack Query, replacing the sample rows | R1.1 | planned | — |
| R1.3 | Snapshot build and publish | Turn campaign changes into a versioned decision index | In: outbox poll, 5–10 s batching, index format in `packages/decisioning`, `snapshots/v{N}` in MinIO, `snapshot:latest` + pub/sub, rollback through `snapshot-builder` | R1.1, R0.5 | planned | — |
| R1.4 | Snapshot load and readiness | `ad-server` always has a current index without pausing requests | In: download and parse in a `Worker`, jittered reloads on pub/sub, not ready until the first load, keep serving the last snapshot on failure, stale-snapshot alert after 5 min (the plan defines "stale": snapshot age or outbox lag) | R1.3, R0.7 | planned | — |
| R1.5 | Direct-sold selection | `ad-server` picks an eligible ad and returns VAST | In: request deadline, zone and time-of-day targeting, competitive separation, creative rotation, house-ad fallback, VAST with signed tracking URLs; listener ID is the app's first-party ID until R2.1. p99 < 15 ms, proved with the R0.7 latency histograms under a scripted burst. Deferred: geo and device (R1.6), caps, pacing and budgets (M2) | R1.4, R0.6 | planned | — |
| R1.6 | Geography and device targeting | Target by country/region and device type | In: in-memory geo-IP database and user-agent rules in `ad-server`, loaded at startup; targeting rules in `decisioning`; fields on R1.1's line items | R1.5 | planned | — |
| R1.7 | Beacon intake | Every beacon is durably recorded once acknowledged | In: token check including maximum age; responses: 400 for a malformed request or unknown `b`, 403 for a bad signature, 410 for an expired token (none retried); the client's peer IP and user agent on every event (needs `serve()` in `packages/obs` to expose `requestIP`); `/readyz` false until the Kafka producer is connected; `beacons.raw` keyed by `event_id`, 204 after ack, 503 when Kafka is down. p99 < 30 ms, proved with the R0.7 latency histograms under a scripted burst. Deferred: forwarded listener headers from SSAI (R4.3) | R0.2, R0.6, R0.7 | planned | — |
| R1.8 | Clean event stream | Duplicates and known invalid traffic never reach counts | In: `stream-workers` dedupe window on `(event_id, beacon_type)`, GIVT filter (known bots, data-center IPs), `beacons.clean`, `dlq.*`. Deferred: spend and caps (R2.2), `burl` (R3.4), rate-based SIVT (R9.5) | R1.7 | planned | — |
| R1.9 | Delivery report | Ad ops see impressions about 2 min behind real time | In: ClickHouse raw tables per [ADR 0009](docs/adr/0009-billing-from-deduplicated-events.md), Kafka engine, hourly and daily rollups (may briefly overcount late duplicates), `reporting-api`, console Reports page | R1.8, R0.5 | planned | — |
| R1.10 | M1 acceptance | Prove the loop end to end | In: the `sim` listener requests an ad, plays it and fires impression and quartile beacons against the `core` profile; automated checks for both "done when" criteria | R1.2, R1.6, R1.9 | planned | — |

## M2: Delivery control

**Done when:** a line item spends evenly over a day under simulated load, overspend stays within
the documented bound, and a daily ledger closes
([state and counters](ARCHITECTURE.md#state-and-counters)).

| ID | Feature | Intent | In scope / deferred | Depends on | Status | Spec |
|---|---|---|---|---|---|---|
| R2.1 | Consent and listener identity | Resolve one `listener_id` per request, respecting consent | In: TCF 2.2 / GPP parsing in `packages/identity` (vendor list loaded in the background), the three-step resolution order plus what happens when no ID resolves (today's mock returns an anonymous ID), wired into `ad-server`. Deferred: consent management, deletion requests (R9.10) | R1.5 | planned | — |
| R2.2 | Spend and frequency-cap counters | Count spend and caps from clean impressions | In: in-memory sums flushed with `HINCRBY` every 1 s, `fc:{listener}:…` keys with TTL, one `MGET` per request in `ad-server`, caps fail open | R1.8, R2.1 | planned | — |
| R2.3 | Pacing controller | Spread spend over the flight | In: `pacing-controller` computes a throttle per line item with `packages/pacing` every 30–60 s from spend and the plan (Postgres), in the campaign time zone and day-parts, and writes `pace:{li}`; `ad-server` re-reads it in the background every 10 s; if ClickHouse is down the last throttles stay | R2.2, R1.9 | planned | — |
| R2.4 | Budget leases | Enforce budgets without hot keys | In: Lua lease script in `packages/pacing`, lease size from the pacing rate (10–30 s of planned spend), the overspend bound (instances × lease size + ads in flight up to the token's maximum age) with a metric and alert, leases fail closed for paid line items | R2.3 | planned | — |
| R2.5 | Daily billing close | An immutable ledger per account per day | In: a daily job per account time zone that recomputes from deduplicated clean events and closes after the grace period, append-only ledger with adjustment entries ([ADR 0009](docs/adr/0009-billing-from-deduplicated-events.md)). Deferred: invoicing and payments | R1.9, R1.1, R0.4 | planned | — |
| R2.6 | Pacing and revenue reports | Ad ops see pacing against plan and revenue | In: pacing and revenue reports and CSV export in `reporting-api` and the console | R2.3, R2.5 | planned | — |
| R2.7 | M2 acceptance under load | Prove even pacing, the overspend bound and the close | In: `sim` load generator against Compose over a real-time window (for example a 2 h flight with hourly day-parts); full-day evenness proved by a `packages/pacing` simulation in unit tests; first capacity numbers into [capabilities.md](docs/capabilities.md#capacity-estimates) | R2.4, R2.6 | planned | — |

## M3: Programmatic

**Done when:** an auction with 4 mock DSPs finishes within `tmax`, slow DSPs are dropped, and
`burl` fires only on impressions.

| ID | Feature | Intent | In scope / deferred | Depends on | Status | Spec |
|---|---|---|---|---|---|---|
| R3.1 | Bid fan-out with deadlines | Ask DSPs for bids inside one deadline | In: parallel bid requests with `tmax` and consent signals, DSP endpoints and limits from service config, keep-alive pools, per-DSP rate limit and circuit breaker, late replies dropped, `x-deadline-ms` from `ad-server`, 4 mock DSPs in `sim` (one slow), OpenRTB bid-request golden fixtures | R1.5, R2.1 | planned | — |
| R3.2 | Winning ad delivery | Serve the winner so our beacons still fire | In: the auction, the DSP's `adm` wrapped in our VAST wrapper; wrapper depth checked on the returned `adm` only, never by fetching; `nurl` and `lurl` from `rtb-gateway` | R3.1 | planned | — |
| R3.3 | Deals and floors | Honor private deals and price floors | In: deal and floor management in `campaign-api` and the console, both in the snapshot, `rtb-gateway` loading the snapshot, sampled `auctions` topic to ClickHouse | R3.2, R1.3 | planned | — |
| R3.4 | Billing notices | Bill DSPs only when the ad plays | In: `burl` carried inside the signed token (never as a URL the player fires), fired by `stream-workers` on clean impressions with retries | R3.2, R1.8 | planned | — |
| R3.5 | Supply transparency | Buyers can verify who sells the inventory | In: `source.schain` in bid requests, a `sellers.json` endpoint, `ads.txt` / `app-ads.txt` guidance for publishers ([standards.md](docs/domain/standards.md)) | R3.1 | planned | — |
| R3.6 | M3 acceptance | Prove the "done when" criterion | In: 4 mock DSPs (one slow) against Compose, auction time within `tmax`, `burl` fired only for played ads | R3.3, R3.4, R3.5 | planned | — |

## M4: Audio delivery

**Done when:** ads are stitched into the sample stream, SSAI impressions pass invalid-traffic
filtering, and podcast logs produce IAB-compliant counts.

| ID | Feature | Intent | In scope / deferred | Depends on | Status | Spec |
|---|---|---|---|---|---|---|
| R4.1 | Creative upload and renditions | Every creative is playable, at a consistent loudness | In: upload to MinIO through `campaign-api`, which enqueues a transcode job; `media-worker` (whose dummy `/jobs/transcode` endpoint is removed) claims the job, transcodes with ffmpeg and normalizes to [EBU R128](docs/domain/standards.md#ebu-r128), writes rendition files and reports them to `campaign-api`, which records them with an outbox row so they reach the snapshot | R0.4, R1.1, R1.3 | planned | — |
| R4.2 | SSAI stitching | Insert ads into a live HLS stream on the server | In: `stream` Compose profile, ad-break detection, decisions from `ad-server` within the break's lead time (`x-deadline-ms`), stitched segments from R4.1's renditions | R1.5, R4.1 | planned | — |
| R4.3 | SSAI beacons and invalid traffic | SSAI impressions count as real listeners, not one server | In: server-side beacons from `ssai-stitcher`; `tracker` accepts the listener's IP and user agent (`X-Forwarded-For`, IAB headers) only from trusted SSAI callers in its config; `stream-workers` filters on those values | R4.2, R1.8 | planned | — |
| R4.4 | Podcast log measurement | Count podcast ad impressions from CDN logs | In: first an ADR on how a download maps to a line item and to an `event_id`, which timestamp sets its partition and billing day, the maximum log delay, and how late log impressions reach billing (longer grace or adjustment entries), superseding ADR 0009 and amending Principle II where needed; then `log-ingest` reading logs from MinIO, IAB Podcast Measurement 2.x rules, impressions into `beacons.raw` | R1.8, R0.5 | planned | — |
| R4.5 | M4 acceptance | Prove all three "done when" criteria | In: sample stream with stitched ads, SSAI impressions through the filter, a sample log set with known IAB counts | R4.3, R4.4 | planned | — |

## M5: Onboarding with AI

**Done when:** a new CSV or API source is mapped, approved and backfilled, with eval scores
logged ([flow 5](ARCHITECTURE.md#5-data-onboarding-the-genai-part)).

| ID | Feature | Intent | In scope / deferred | Depends on | Status | Spec |
|---|---|---|---|---|---|---|
| R5.1 | Connectors and profiling | Read a new source and describe its data | In: CSV and one HTTP API connector in `packages/connectors`, field profiling, `onboarding` endpoints | R0.3, R0.6 | planned | — |
| R5.2 | AI client and evals | Call a model safely and score what it returns | In: `ai` Compose profile (LiteLLM or Ollama), client and prompt registry in `packages/ai`, cost tracking, eval harness with logged scores | R5.1 | planned | — |
| R5.3 | Proposed mappings with review | A model proposes, validators and a person decide | In: mapping proposals, deterministic validators, versioned mapping registry, console Onboarding page for approve and edit | R5.2 | planned | — |
| R5.4 | Backfill and live sync | Load history and keep the source flowing | In: first decide where onboarded records land (topic, key, consumer, State and Kafka topic rows); imported delivery counts stay a separate dataset that never feeds spend, caps or billing; then backfill and sync as jobs, with retries | R5.3, R0.2, R0.4 | planned | — |
| R5.5 | M5 acceptance | Prove the "done when" criterion | In: one CSV and one API source mapped, approved and backfilled, with eval scores logged | R5.4 | planned | — |

## Post-MVP

R0 and M1–M5 are the MVP: a working ad server, exchange, audio delivery and data onboarding. The
milestones below close the gaps against AdsWizz listed in the [AdsWizz gap map](docs/adswizz-gap-map.md).
Their entries are coarser than the MVP's. Before a milestone starts, refine its entries' scope, and
add any ADR, State row or Kafka topic row its entries need. The rules don't change for post-MVP work:
forecasts, models and LLM calls stay off the hot path; whatever they produce reaches `ad-server`
through the snapshot or Valkey.

## M6: Forecasting and guaranteed sales

**Done when:** a booking for a zone and a targeting set gets a 90-day availability forecast, a
guaranteed line item reserves that inventory and delivers it within 5% of plan in `sim`, and a
programmatic guaranteed deal serves at its fixed price.

| ID | Feature | Intent | In scope / deferred | Depends on | Status | Spec |
|---|---|---|---|---|---|---|
| R6.1 | Inventory forecast | Predict available impressions by zone and targeting, 90 days ahead | In: an ADR choosing the method (seasonal baseline from ClickHouse history to start) and the owning app; daily and hourly forecasts by zone, geo, device and day-part; already-booked inventory subtracted; forecast accuracy tracked against actual delivery; a State row for the forecast store. Deferred: episode-level forecasts (R7.3) | R1.9, R2.3 | planned | — |
| R6.2 | Forecasts in the console | Ad ops check availability before booking | In: an availability check when creating or editing a line item, manual forecast adjustments with an audit trail, and a forecast view in `reporting-api` and the console | R6.1, R1.2 | planned | — |
| R6.3 | Reservations and guaranteed line items | Sell "N impressions in this audience" and keep the promise | In: a guaranteed line-item type that reserves forecast inventory, priority over non-guaranteed demand in `decisioning`, under-delivery alerts and make-good line items. Deferred: cross-publisher reservations | R6.1, R2.4 | planned | — |
| R6.4 | Predictive pacing | Pace to the expected traffic shape, not a flat line | In: `pacing-controller` plans spend against the R6.1 hourly forecast; a `packages/pacing` simulation proving less end-of-day catch-up than R2.3's even pacing | R6.1, R2.3 | planned | — |
| R6.5 | Programmatic guaranteed | Reserved inventory bought through OpenRTB at a fixed price | In: PG deals in `campaign-api` and the snapshot, fixed-price deals in `rtb-gateway`, reservation from R6.3, a report of DSP non-bids on a PG deal | R6.3, R3.3 | planned | — |
| R6.6 | M6 acceptance | Prove the "done when" criterion | In: a forecast checked against a `sim` traffic replay, a guaranteed line item delivering within 5% of plan, a PG deal against a mock DSP | R6.2, R6.4, R6.5 | planned | — |

## M7: Podcast monetization

**Done when:** a podcast episode downloaded through open-sirius carries dynamically inserted
pre-, mid- and post-roll ads, the ads are counted under IAB Podcast Measurement 2.x, and a
future episode can be targeted before it's published.

| ID | Feature | Intent | In scope / deferred | Depends on | Status | Spec |
|---|---|---|---|---|---|---|
| R7.1 | Podcast catalog and ad markers | Shows, episodes and their ad breaks are known to the control plane | In: first an ADR on download-time insertion: the owning app, the file cache, how a download maps to a decision and an `event_id` (this revisits R4.4's ADR); then shows, episodes, release schedules and pre/mid/post-roll markers in `campaign-api` and the domain model; RSS ingest of existing feeds | R1.1, R4.4 | planned | — |
| R7.2 | Download-time ad insertion | Stitch ads into an episode file as it is downloaded | In: the insertion service from R7.1's ADR stitches R4.1 renditions at the markers, gets decisions from `ad-server`, and supports byte ranges and CDN caching of the stitched parts; downloads are counted by `log-ingest` under R4.4's rules. Deferred: video episodes (R8.7) | R7.1, R4.1, R1.5 | planned | — |
| R7.3 | Episode targeting and forecasting | Sell an episode before it's released | In: targeting by show, episode and category; episodes targetable once scheduled; forecasts from each show's release cadence and download curve, extending R6.1 | R7.1, R6.1 | planned | — |
| R7.4 | Host-read ads | Run host-read campaigns across many shows from one brief | In: briefs, host script approval, host recordings uploaded as creatives, baked-in versus dynamically inserted host reads, per-show pricing | R7.2, R8.1 | planned | — |
| R7.5 | Podcast listener signals | Measure real listening and respect listener choices | In: IAB Remote Audio Data (RAD) intake into `tracker` as beacons, listener ad preferences (categories they opt out of) applied in `decisioning` | R7.2, R2.1 | planned | — |
| R7.6 | Podcast hosting | Publishers host shows on open-sirius | In: episode upload and publishing, generated RSS feeds, a web player embed, show analytics from R4.4 counts. Deferred: YouTube and video publishing | R7.1 | planned | — |
| R7.7 | M7 acceptance | Prove the "done when" criterion | In: a sample show with stitched downloads, IAB 2.x counts checked against a known log set, a scheduled episode sold before release; a written self-assessment against IAB Podcast Measurement 2.x ahead of any certification audit | R7.3, R7.4, R7.5, R7.6 | planned | — |

## M8: Formats and creative

**Done when:** every creative passes a review queue before it serves, a break holds a sequenced
pod with a companion banner, and a synthetic-voice creative with dynamic variants is generated,
approved and served.

| ID | Feature | Intent | In scope / deferred | Depends on | Status | Spec |
|---|---|---|---|---|---|---|
| R8.1 | Creative review and ad quality | Nothing serves until it is approved | In: a review queue with rejection reasons and an audit trail, advertiser category and domain exclusions per publisher, creative preview in the console; only approved creatives reach the snapshot | R1.2, R4.1 | planned | — |
| R8.2 | Companion display | Show a banner in sync with the audio ad | In: VAST `CompanionAds` from `packages/vast`, image upload and sizes, companion beacons | R1.5, R4.1 | planned | — |
| R8.3 | Ad pods and sequencing | Fill a break with an ordered pod | In: pod building to the break's duration, sequencing and position rules (first in pod, pre/mid/post), competitive separation across the pod, VAST ad pods | R1.5, R4.2 | planned | — |
| R8.4 | Dynamic creative | Pick a creative variant from context at decision time | In: variants of one creative keyed by location, time, device and day-part, chosen in `decisioning` from the in-memory index; variant-level reporting. Deferred: weather and content signals (R9.4) | R1.6, R8.1 | planned | — |
| R8.5 | Synthetic voice creatives | Write a script and get finished audio | In: text-to-speech through `packages/ai` (provider chosen in the plan), script templates whose variants become R8.4 variants, rendered offline by `media-worker` to R4.1 renditions, then the R8.1 review; never generated per request | R5.2, R8.4 | planned | — |
| R8.6 | Voice replicas with talent approval | Use a real voice only with its owner's consent | In: voice profiles tied to a consenting talent, talent approval of every ad that uses their voice, revocation that pulls the creatives | R8.5 | planned | — |
| R8.7 | Video and rewarded formats | Serve video ads and video podcasts | In: video `MediaFile` renditions in `media-worker`, video in R7.2's insertion for video podcast episodes, rewarded "listen ad-free" units billed on completion | R8.2, R7.2 | planned | — |
| R8.8 | M8 acceptance | Prove the "done when" criterion | In: a rejected and an approved creative, a sequenced pod with companions, a synthetic-voice creative with variants served by context | R8.3, R8.6, R8.7 | planned | — |

## M9: Data, identity and measurement

**Done when:** a campaign targets a first-party segment and an episode-suitability tier, a
universal ID reaches DSPs in the bid request, a conversion is attributed to an exposure, and a
deletion request removes the listener's data everywhere.

| ID | Feature | Intent | In scope / deferred | Depends on | Status | Spec |
|---|---|---|---|---|---|---|
| R9.1 | Universal IDs | Pass consented identity to buyers | In: UID2, EUID, ID5 and RampID read from requests or SDK signals in `packages/identity`, only with consent; `user.eids` in OpenRTB; never logged or exported (constitution) | R2.1, R3.1 | planned | — |
| R9.2 | Audience segments | Target first-party and partner audiences | In: segments built from onboarded data (M5) and partner uploads (Permutive-style), listener-to-segment membership in Valkey with a State row, segment targeting in `decisioning`. Onboarded delivery counts still never feed spend, caps or billing | R5.4, R1.6 | planned | — |
| R9.3 | Contextual and brand suitability | Know what an ad would run next to | In: speech-to-text and classification of episodes and stream segments into the IAB Content Taxonomy and GARM tiers through `packages/ai`, run offline and before release; results in the snapshot; pre-bid suitability signals to DSPs | R5.2, R7.1, R1.3 | planned | — |
| R9.4 | Content and environment targeting | Target by genre, mood and weather | In: genre and mood from R9.3 and content metadata, weather from a reference feed loaded in the background (never per request); targeting rules in `decisioning`; R8.4 variants keyed by these signals | R9.3, R8.4 | planned | — |
| R9.5 | Rate-based SIVT | Catch invalid traffic that lists miss | In: shared per-listener and per-IP rate counters (State row and failure-policy row first), SIVT rules in `stream-workers`, filtered events in `dlq.*` with a reason | R1.8 | planned | — |
| R9.6 | Open Measurement and verification | Third parties can verify our impressions | In: OMID `Verification` in VAST, verification vendor tags per campaign, pass-through for DSP-supplied verification | R1.5 | planned | — |
| R9.7 | Conversion attribution | Show advertisers what the ads caused | In: a conversion pixel endpoint, exposure-to-conversion matching within a window from clean impressions, attribution reports; only consented identity | R1.8, R2.1 | planned | — |
| R9.8 | Partner measurement and clean rooms | Share exposure data without sharing listeners | In: exposure exports for brand-lift and MMM partners, a clean-room export (LiveRamp or Snowflake style) with hashed, consented IDs only | R1.9, R9.1 | planned | — |
| R9.9 | Exposure retargeting | Reach listeners again on other screens | In: exposed-listener audiences exported as segments to DSPs for display and CTV retargeting, through R9.1's consented IDs | R9.1, R9.2 | planned | — |
| R9.10 | Privacy operations | Honor consent and deletion requests | In: consent management for publishers, data-subject access and deletion requests propagated to Postgres, Valkey, ClickHouse and exports, with a completion log | R2.1 | planned | — |
| R9.11 | M9 acceptance | Prove the "done when" criterion | In: segment and suitability targeting in `sim`, `user.eids` in a mock DSP's bid request, an attributed conversion, a deletion checked across every store | R9.4, R9.5, R9.6, R9.7, R9.8, R9.9, R9.10 | planned | — |

## M10: Publisher reach

**Done when:** a sample web and mobile app play ads through the open-sirius SDK with device
signals and an interactive ad, an Icecast stream gets stitched ads, and the platform serves from
two regions.

| ID | Feature | Intent | In scope / deferred | Depends on | Status | Spec |
|---|---|---|---|---|---|---|
| R10.1 | Web player SDK | Client-side insertion for web players | In: a TypeScript SDK that requests ads, plays VAST and fires beacons, including on poor networks; a sample page in `sim` | R1.7, R2.1 | planned | — |
| R10.2 | Mobile SDKs | Client-side insertion in iOS and Android apps | In: first an ADR on languages and repository layout (the SDKs can't run on Bun); then iOS and Android SDKs with the same behavior as R10.1, and Open Measurement | R10.1 | planned | — |
| R10.3 | SDK device signals | Target on how the listener is listening | In: headphones, volume, Bluetooth, motion and (consented) location from the SDKs as request signals, targeting rules in `decisioning` | R10.2 | planned | — |
| R10.4 | Interactive ads | Listeners respond to an ad | In: SIMID rendering in the SDKs, voice-response and shake-to-act ads, interaction beacons | R10.2, R8.2 | planned | — |
| R10.5 | More stream protocols | Insert ads into streams that aren't HLS | In: Icecast/SHOUTcast and progressive MP3/AAC streams in `ssai-stitcher`, alternative streams for geo-blocked content | R4.2 | planned | — |
| R10.6 | Multi-region | Serve listeners from more than one region | In: an ADR first; Valkey Cluster support, snapshot replication to each region, geo-routing, per-region Kafka with cross-region aggregation for reports and billing | R2.7, R3.6 | planned | — |
| R10.7 | M10 acceptance | Prove the "done when" criterion | In: the sample apps, an Icecast stream with stitched ads, a two-region Compose setup with one region failed over | R10.3, R10.4, R10.5, R10.6 | planned | — |

## M11: Yield, money and enterprise

**Done when:** automated floors raise revenue over fixed floors in a `sim` replay, a real DSP
integration passes its certification checklist, and a month closes into an invoice in the
advertiser's currency.

| ID | Feature | Intent | In scope / deferred | Depends on | Status | Spec |
|---|---|---|---|---|---|---|
| R11.1 | Floor and yield optimization | Set floors and mix direct and programmatic for revenue | In: floor suggestions from the sampled `auctions` data, listen-through prediction from clean events, models trained offline and shipped through the snapshot, A/B comparison against fixed floors | R3.3, R6.1 | planned | — |
| R11.2 | Buyer packages and data controls | Package inventory and choose what each buyer sees | In: curated packages across publishers and zones (Supply Packs), per-buyer field redaction in bid requests | R3.5 | planned | — |
| R11.3 | DSP integrations | Connect to real DSPs | In: per-DSP adapters and quirks in `rtb-gateway`, a certification checklist, integrations with at least one major DSP's sandbox | R3.6 | planned | — |
| R11.4 | Invoicing and multi-currency | Turn the ledger into invoices in the buyer's currency | In: an ADR amending [ADR 0010](docs/adr/0010-money-as-integer-micros.md) for currency conversion, monthly invoices from closed ledger days, exchange rates fixed at close. Deferred: payment collection | R2.5 | planned | — |
| R11.5 | Scheduled reports | Reports that arrive by themselves | In: saved report templates, scheduled and one-off runs, delivery to email or object storage | R2.6 | planned | — |
| R11.6 | Self-serve creative builder | Advertisers make their own ads | In: a console flow from script to synthetic voice (R8.5) and companion banner (R8.2), sent to the R8.1 review queue | R8.5, R8.2 | planned | — |
| R11.7 | Enterprise access | SSO, service identity and tenant isolation | In: SSO/OIDC in Better Auth, service-to-service auth, isolation of tenants' data beyond advertiser accounts | R0.8 | planned | — |
| R11.8 | M11 acceptance | Prove the "done when" criterion | In: a floor A/B replay in `sim`, the DSP checklist passed in a sandbox, a monthly invoice in a second currency | R11.1, R11.2, R11.3, R11.4, R11.5, R11.6, R11.7 | planned | — |

## Later

Not scheduled. Each needs a roadmap entry, and some an ADR, before work starts.

- **Optional VAST elements** not covered by R8.2 (companions), R8.3 (pods) or R9.6 (verification).
- **Protobuf for `beacons.*`**, if throughput demands it.
- **ClickHouse TTL** moving old raw events to MinIO.
- **Deployment packaging:** `bun build --compile` binaries in distroless images (ADR 0001). The
  `media-worker` image also needs ffmpeg.
- **File-based TanStack routes** via `@tanstack/router-cli`, and re-enabling HMR in the console.
- **pgvector / RAG** over specs and docs in the control plane.
