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
| R0.5 | Store clients and readiness | Each app talks to its real stores and reports ready only when it can | In: `Bun.redis` for Valkey, ClickHouse over HTTP with migrations in `infra/clickhouse/`, MinIO through Bun's S3 client, real `/readyz` checks per app, the console's live service list (replaces the `/api/services` mock). Deferred: Valkey Cluster | R0.3 | planned | — |
| R0.6 | Event schemas and tracking token | One source for event shapes and the signed token | In: event payloads in `packages/schema` (Zod), JSON Schema export to the Redpanda registry, `packages/api` inputs moved onto it; topic names and keys in `packages/events`; the token format there with `event_id`, issue time and maximum age; the beacon URL parameters (`b`, `tk`) in `packages/schema` | R0.2 | planned | — |
| R0.7 | Observability baseline | Measure latency budgets, see errors, and let agents trace their changes | In: OpenTelemetry (SDK 3.x) in `packages/obs` per [ARCHITECTURE.md: Observability](ARCHITECTURE.md#observability): background OTLP export to SigNoz in the `obs` profile, `@hono/otel` server spans, `withSpan()` and a traced `fetch` with `traceparent` and `x-deadline-ms`, Kafka header propagation helpers, exceptions on spans, logs with `trace_id`, sampling (`always_on` locally, ~1% elsewhere, forced sampling only from trusted callers), latency histograms per budget row, one SigNoz alert rule as the pattern, `OTEL_SDK_DISABLED` for tests, `scripts/signoz.ts` checked against a live SigNoz. Per [ADR 0012](docs/adr/0012-signoz-for-observability.md) | R0.1 | planned | — |
| R0.8 | Control-plane sign-in | Real users and tenants on every control-plane write | In: Better Auth in `packages/auth` (Drizzle adapter, factory taking its database), the handler at `/api/auth/*` in `console`, auth tables in the R0.3 migrations, email and password sign-in, organizations as advertiser accounts, roles `admin`, `ad-ops` and `advertiser`, a console sign-in page (shadcn/ui), a read-only session check (`disableSessionRefresh`, read-only credentials) as Hono middleware that `campaign-api`, `reporting-api` and `onboarding` use instead of the dev token, the console proxy to those services forwarding the cookie, an in-memory test double in the `testing` export. Deferred: SSO/OIDC and service-to-service auth (Later). Per [ADR 0011](docs/adr/0011-better-auth-for-control-plane.md) | R0.3 | planned | — |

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
| R1.8 | Clean event stream | Duplicates and known invalid traffic never reach counts | In: `stream-workers` dedupe window on `(event_id, beacon_type)`, GIVT filter (known bots, data-center IPs), `beacons.clean`, `dlq.*`. Deferred: spend and caps (R2.2), `burl` (R3.4), rate-based SIVT (Later) | R1.7 | planned | — |
| R1.9 | Delivery report | Ad ops see impressions about 2 min behind real time | In: ClickHouse raw tables per [ADR 0009](docs/adr/0009-billing-from-deduplicated-events.md), Kafka engine, hourly and daily rollups (may briefly overcount late duplicates), `reporting-api`, console Reports page | R1.8, R0.5 | planned | — |
| R1.10 | M1 acceptance | Prove the loop end to end | In: the `sim` listener requests an ad, plays it and fires impression and quartile beacons against the `core` profile; automated checks for both "done when" criteria | R1.2, R1.6, R1.9 | planned | — |

## M2: Delivery control

**Done when:** a line item spends evenly over a day under simulated load, overspend stays within
the documented bound, and a daily ledger closes
([state and counters](ARCHITECTURE.md#state-and-counters)).

| ID | Feature | Intent | In scope / deferred | Depends on | Status | Spec |
|---|---|---|---|---|---|---|
| R2.1 | Consent and listener identity | Resolve one `listener_id` per request, respecting consent | In: TCF 2.2 / GPP parsing in `packages/identity` (vendor list loaded in the background), the three-step resolution order plus what happens when no ID resolves (today's mock returns an anonymous ID), wired into `ad-server`. Deferred: consent management, deletion requests | R1.5 | planned | — |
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

## Later

Not scheduled. Each needs a roadmap entry, and some an ADR, before work starts.

- **Service-to-service auth and SSO/OIDC** (console sign-in is [R0.8](#r0-foundations)).
- **Rate-based SIVT** (per listener or IP): beacons are keyed by `event_id`, so it needs shared
  counters, a State row and a failure-policy row first.
- **Podcast ad insertion at download time:** no service or flow in ARCHITECTURE.md does it yet.
  Needs a design decision first.
- **VAST companions** and other optional VAST elements.
- **Protobuf for `beacons.*`**, if throughput demands it.
- **ClickHouse TTL** moving old raw events to MinIO.
- **Deployment packaging:** `bun build --compile` binaries in distroless images (ADR 0001). The
  `media-worker` image also needs ffmpeg.
- **File-based TanStack routes** via `@tanstack/router-cli`, and re-enabling HMR in the console.
- **Valkey Cluster** support in `Bun.redis`, tested against a 3-node cluster.
- **pgvector / RAG** over specs and docs in the control plane.
- **Multi-tenant isolation** beyond advertiser accounts and publishers.
- Everything in [capabilities.md: Not covered yet](docs/capabilities.md#not-covered-yet).
