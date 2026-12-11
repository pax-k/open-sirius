# Capabilities and limits

What open-sirius does once the MVP milestones in [ROADMAP.md](../ROADMAP.md) (R0–M5) are done
(what the [post-MVP milestones](../ROADMAP.md#post-mvp) add is under [Not covered yet](#not-covered-yet)), how well it should do it, and what it
deliberately doesn't do. None of it works yet: the repo is scaffolded with mocks (see the
[README](../README.md) status).

> Every number here is a design target or an estimate, to be measured with the `sim` load
> generator (R2.7). How each property is achieved is in [ARCHITECTURE.md](../ARCHITECTURE.md).

## Features

### Publishers (supply side)

- Ad zones served over VAST 4.x, which works with any standard audio player.
- Live audio streams with ads stitched in on the server (SSAI), at ad-break markers in HLS.
- Podcast ad impressions counted from CDN logs under IAB Podcast Measurement 2.x. (Inserting ads
  at download time is not covered; see [Not covered yet](#not-covered-yet).)
- Creatives transcoded to standard renditions and loudness-normalized (EBU R128), so ads aren't
  louder than the content.
- Competitive separation: two advertisers from the same category never share a break.
- Supply transparency through ads.txt, sellers.json and SupplyChain.

### Advertisers and ad operations (direct-sold)

- Advertisers, campaigns, line items, creatives, budgets and flight dates.
- Targeting by zone, geography, device, time of day and listener frequency.
- Even pacing across the day in the campaign's time zone, with day-parting.
- Frequency caps per listener over any time window.
- Delivery, pacing and revenue reports in the console, near real time.

### Programmatic

- An OpenRTB 2.6 exchange running auctions against several DSPs at once, within the request's
  deadline.
- Private deals (`pmp.deals`), price floors and the open auction.
- Win and billing notices. The billing notice (`burl`) is sent only when the ad actually plays.

### Data and AI

- Connectors that map new data sources into one canonical schema.
- AI-proposed field mappings, checked by deterministic validators and evals, then approved by a
  person before going live.
- A versioned mapping registry, plus backfill of historical data.
- A daily, append-only billing ledger.

## Technical properties

Latency and freshness targets (direct-sold and RTB decisions, beacons, campaign change → live,
impression → report) are in [ARCHITECTURE.md: Latency budgets](../ARCHITECTURE.md#latency-budgets).
The other properties:

| Property | Target |
|---|---|
| Pacing reaction time | 30–60 s |
| Rollback of campaign data | Seconds: point `snapshot:latest` at an older version |
| Delivery semantics | At least once end to end, with dedupe in `stream-workers`. Billing is exact: each closed day is recomputed from deduplicated clean events ([ADR 0009](adr/0009-billing-from-deduplicated-events.md)). Reports read incremental rollups and may briefly overcount late duplicates |
| Horizontal scaling | `ad-server`, `tracker`, `rtb-gateway` and `stream-workers` are stateless or partitioned; add instances |

What each dependency's failure does to listeners and to the business is in
[ARCHITECTURE.md: Failure policy](../ARCHITECTURE.md#failure-policy).

## Capacity (estimates)

- **`ad-server`:** about 1–3k decisions/s per core. Producing the VAST XML and parsing JSON cost
  more than the decision itself.
- **Beacons:** a capacity estimate of about 6 per played ad (impression, start, three quartiles,
  complete), so 1k ads/s means roughly 6k beacons/s. The full list of beacon types is
  `BEACON_TYPES` in [packages/schema](../packages/schema/src/index.ts).
- **One-machine Compose setup:** low thousands of ads/s.
- **Scaling out:** `ad-server` and `tracker` scale linearly by adding instances.

What saturates next, in order:
1. **Valkey**, from the frequency-cap read on each request. Fix: Valkey Cluster, sharded by
   listener.
2. **ClickHouse ingest.** It comes much later, since a single node takes over 100k rows/s. Fix:
   replicas and sharding.
3. **Redpanda.** Fix: more partitions and brokers.

## Limits

### Deliberate trade-offs

- **Frequency caps can overshoot slightly.** Ads already fetched still play before their
  impression is counted.
- **Spend can exceed budget by a bounded amount.** The bound and how it is monitored are in
  [ARCHITECTURE.md: Budget leases](../ARCHITECTURE.md#budget-leases).
- **Reports lag real time** (target in [Latency budgets](../ARCHITECTURE.md#latency-budgets)).
  Billing is final only after the daily close.
- **Sampling:** only a sample of losing bids is logged ([Kafka topics](../ARCHITECTURE.md#kafka-topics)),
  and only a sample of requests is traced (R0.7).
- **IP + user agent identity is weak.** It's used for frequency caps only. Shared networks
  (offices, mobile carriers) blur listeners together
  ([Listener identity](../ARCHITECTURE.md#listener-identity)).
- **Frequency caps fail open when Valkey is down.** Delivery is prioritized over strict caps.

### Not covered yet

What the MVP (R0–M5) leaves out, roughly by importance. Each item names the [post-MVP](../ROADMAP.md#post-mvp) entries that cover it. How each gap compares with AdsWizz: [AdsWizz gap map](adswizz-gap-map.md).

1. **Inventory forecasting.** Selling a guaranteed campaign ("1M impressions in this audience next
   month") needs a prediction of available impressions. This is the biggest gap for direct-sold. Post-MVP: M6.
2. **Machine learning in decisions.** No prediction of listen-through rates, no automated floor
   optimization, no yield optimization. Ranking is rule-based. Post-MVP: R6.4, R11.1.
3. **Brand safety and contextual targeting for audio.** That needs speech-to-text and
   classification of the surrounding content. It would fit the GenAI control plane. Post-MVP: R9.3, R9.4.
4. **Creative approval workflow.** No review queue, audit trail or rejection reasons. Post-MVP: R8.1.
5. **Strong invalid-traffic detection.** GIVT filtering only (R1.8); no rate-based SIVT, third-party
   verification or MRC accreditation. Post-MVP: R9.5, R9.6.
6. **Identity and privacy.** No identity graph, clean rooms or UID2, and no handling of
   data-subject deletion requests. Consent signals are read but not managed. Post-MVP: R9.1, R9.8, R9.10.
7. **Multi-region.** One region; no geo-routing or cross-region Valkey. Post-MVP: R10.6.
8. **Money.** A ledger, but no invoicing, payments or currency conversion. Post-MVP: R11.4 (payment collection not
   scheduled).
9. **Buy side.** open-sirius is an ad server and exchange, not a DSP. Not planned.
10. **Player SDK.** No SDK for client-side insertion; it relies on standard VAST players. Post-MVP: R10.1, R10.2.
11. **Podcast ad insertion at download time.** The MVP only measures podcasts from CDN logs
    (R4.4). Post-MVP: R7.1, R7.2.

### Out of scope

- **Satellite broadcast.** It's one-to-many and can't target individual listeners, so it's sold
  as linear inventory, not through ad tech.

## Open risks

This table is the one living home for stack and runtime risks. ADRs and ARCHITECTURE.md link here
instead of restating them. When a check runs, update its row (or delete it once the risk is
retired).

| Risk | How to check | Checked in | Fallback |
|---|---|---|---|
| Bun tail latency under garbage-collection pressure: a single event loop and GC pauses may break the direct-sold budget at high request rates | Load test `ad-server` with the `sim` load generator at target request rates | [R2.7](../ROADMAP.md#m2-delivery-control) | Port `ad-server` to Go, Rust or Java; `decisioning` is pure, so the logic moves unchanged and is checked against the same golden fixtures |
| OpenTelemetry on Bun: auto-instrumentation produces no spans for `fetch`, `Bun.serve`, `Bun.sql` or `Bun.redis` (checked on Bun 1.4.1, December 2026) | After each Bun upgrade, check whether `@opentelemetry/instrumentation-undici` traces `fetch` (Bun PR #49415, merged after 1.4.5) | [R0.7](../ROADMAP.md#r0-foundations), then every Bun upgrade | Manual spans through `packages/obs` helpers ([ARCHITECTURE.md: Observability](../ARCHITECTURE.md#observability)) |
| SigNoz on a fresh install accepts no OTLP until the first admin signs up (its collector runs a no-op pipeline until OpAMP pushes the real config) | Checked 2026-12-11 with SigNoz v0.154.0. CI that needs SigNoz must create the first user through the API before exporting | [R0.7](../ROADMAP.md#r0-foundations) | Export to a plain OpenTelemetry collector in CI |
| Kafka client under Bun: KafkaJS is effectively unmaintained | Produce and consume with `acks=all` against Redpanda using `@confluentinc/kafka-javascript` (librdkafka) | [R0.2](../ROADMAP.md#r0-foundations) | Redpanda's HTTP proxy (Pandaproxy), recorded in an ADR if it wins |
| `Bun.redis` support for Valkey Cluster (dev uses a single node) | Test against a 3-node cluster before production | [R10.6](../ROADMAP.md#m10-publisher-reach) (R0.5 defers it) | A Cluster-aware client for Bun |
| Hono 5 is a new major version: middleware, docs and examples may still target Hono 4, and `hc` types may change | Pinned through the workspace catalog. On each Hono upgrade, run every app's tests and re-check `@hono/zod-validator` and any new middleware | Every Hono upgrade | Stay on the last working 5.x release, or pin Hono 4 |
| TanStack Router without Vite: file-based routing relies on a Vite plugin | Code-based routes work with Bun HTML imports today. Before adopting file-based routes, check that `@tanstack/router-cli` can generate the route tree | [ROADMAP Later](../ROADMAP.md#later) (file-based routes) | Keep code-based routes |
| Bun dev-server HMR with TanStack Router | Crashes on load today (Bun 1.4.1, router 1.17x: `reading 'replaceRouteChunk'`, from a circular import in `@tanstack/router-core`), so the console runs with `hmr: false` in `apps/console/src/index.ts`. Re-test with HMR on after each Bun or router upgrade | [ROADMAP Later](../ROADMAP.md#later) (re-enable HMR) | HMR stays off; dev bundles without HMR and production bundles work |
| Bun's isolated linker for workspaces: each workspace sees only the dependencies it declares, so packages that rely on hoisting (such as React peer dependencies) can break | Check that `bun install`, `bun test` and `tsc` resolve workspace packages and the catalog in a clean install and in CI; check each new UI dependency | [R0.1](../ROADMAP.md#r0-foundations) (clean-install check) | Switch to the hoisted linker (`[install] linker = "hoisted"` in a root `bunfig.toml`, or `bun install --linker hoisted`) |
| Console build without Vite: Tailwind through `bun-plugin-tailwind` | Checked 2026-12-11: dev server (bunfig `[serve.static]`) and compiled build (`apps/console/build.ts`; the CLI `bun build` skips the plugin) both emit Tailwind CSS. Re-check after Bun or Tailwind upgrades | Every Bun or Tailwind upgrade | Pre-build the CSS with the Tailwind CLI |
| Capacity estimates | First numbers from `sim` load tests, then re-measured at each milestone's acceptance entry | [R2.7](../ROADMAP.md#m2-delivery-control) | Revise the numbers on this page |
