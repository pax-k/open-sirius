# Glossary

Ad-tech and open-sirius terms, alphabetical. Each row is one line; the link goes to the term's design home. For how the parts fit together, start with [Ad tech 101](ad-tech-101.md).

| Term | Meaning |
|---|---|
| **Account** | An advertiser as a billing account, with its own time zone and one currency ([R1.1](../../ROADMAP.md#m1-direct-sold-loop), [Domain model](../../ARCHITECTURE.md#domain-model), [ADR 0010](../adr/0010-money-as-integer-micros.md)) |
| **Ad break** | A slot in the content where one or more ads play, marked in live streams by cue markers in HLS |
| **ads.txt / app-ads.txt** | A file on the publisher's domain listing who is allowed to sell its inventory ([standards](standards.md#supply-transparency)) |
| **Adjustment entry** | A ledger entry on a later day that corrects a closed day; closed days are never edited ([ADR 0009](../adr/0009-billing-from-deduplicated-events.md)) |
| **Auction** | Picking the winning bid for an impression; open-sirius runs it in `rtb-gateway` ([R3.2](../../ROADMAP.md#m3-programmatic)) |
| **Backfill** | Loading historical data from a newly onboarded source ([R5.4](../../ROADMAP.md#m5-onboarding-with-ai)) |
| **Beacon** | An HTTP call fired when an ad event happens. Also called a tracking pixel ([flow 3](../../ARCHITECTURE.md#3-events)) |
| **Beacon type** | The kind of event a beacon reports; the one list is `BEACON_TYPES` in `packages/schema` |
| **Bid request / bid response** | The OpenRTB messages between exchange and DSP ([standards](standards.md#openrtb-26)) |
| **Budget lease** | The right for one `ad-server` instance to spend up to N on a line item for T seconds without asking Valkey again. Drawing it down is a reservation, not spend; stored in `lease:{li}` ([Budget leases](../../ARCHITECTURE.md#budget-leases), [ADR 0003](../adr/0003-count-at-impression-with-budget-leases.md)) |
| **`burl`** | Billing notice URL in an OpenRTB bid. Carried inside the tracking token and fired by `stream-workers` only when the ad plays ([R3.4](../../ROADMAP.md#m3-programmatic)) |
| **Canonical schema** | The single internal data model that every onboarded source is mapped into (`packages/schema`) |
| **Circuit breaker** | Stops calling a failing dependency (such as a DSP) until a probe call succeeds ([Failure policy](../../ARCHITECTURE.md#failure-policy)) |
| **Clean events** | Beacons that passed dedupe and the GIVT filter, on `beacons.clean`; the only input to counts and billing ([Kafka topics](../../ARCHITECTURE.md#kafka-topics)) |
| **Closed day** (daily close) | An account-local day whose totals are final: it closes after the grace period, and no event is accepted for it afterwards ([ADR 0009](../adr/0009-billing-from-deduplicated-events.md), [R2.5](../../ROADMAP.md#m2-delivery-control)) |
| **Competitive separation** | Rule that ads from competing advertisers don't play in the same break |
| **Constitution** | The rules every spec and plan is checked against, in [`.specify/memory/constitution.md`](../../.specify/memory/constitution.md) ([ADR 0008](../adr/0008-spec-driven-development.md)) |
| **Contract** | Defined in the [constitution's Definitions](../../.specify/memory/constitution.md#definitions); where each kind lives is Principle V |
| **Control plane** | The non-real-time side: campaign management, snapshots, pacing, onboarding ([System overview](../../ARCHITECTURE.md#system-overview)) |
| **CPM** | Cost per 1,000 impressions; stored as `cpmMicros` ([ADR 0010](../adr/0010-money-as-integer-micros.md)) |
| **Creative** | The ad itself; in audio, the audio file plus its metadata |
| **CSAI** | Client-side ad insertion: the player fetches and plays the ad |
| **DAI** | Dynamic ad insertion: ads chosen at request time instead of baked into the content. In podcasts, at download time, which open-sirius adds post-MVP ([R7.2](../../ROADMAP.md#m7-podcast-monetization)) |
| **Day-parting** | Restricting delivery to certain hours or days, set on the campaign in its time zone ([R1.1](../../ROADMAP.md#m1-direct-sold-loop)) |
| **Deal** | An agreement between a publisher and a buyer, identified by a deal ID in OpenRTB (`pmp.deals`) ([R3.3](../../ROADMAP.md#m3-programmatic)) |
| **Deadline** | The time a request has left. Passed down every call in open-sirius as `x-deadline-ms` ([Latency budgets](../../ARCHITECTURE.md#latency-budgets)) |
| **Decision** | `ad-server` choosing an ad. Not the same as an impression: many decisions are never played |
| **Decision index** | The in-memory structure `ad-server` decides from, in the format defined by `packages/decisioning`; a snapshot is one version of it ([flow 1](../../ARCHITECTURE.md#1-control-plane--hot-path)) |
| **Decision priority** | The order in which direct-sold, programmatic and house line items compete ([Decision priority](../../ARCHITECTURE.md#decision-priority)) |
| **Dedupe** | Dropping duplicate events. open-sirius dedupes on `(event_id, beacon_type)` ([ADR 0006](../adr/0006-event-keying-and-dedupe.md)) |
| **Dedupe window** | The bounded, time-sized in-memory set of keys each `stream-workers` partition has already seen ([ADR 0006](../adr/0006-event-keying-and-dedupe.md), [R1.8](../../ROADMAP.md#m1-direct-sold-loop)) |
| **DLQ** | Dead-letter queue: where events that fail processing go for inspection and replay ([Kafka topics](../../ARCHITECTURE.md#kafka-topics)) |
| **DSP** | Demand-side platform: buys impressions automatically for advertisers |
| **eCPM** | Effective revenue per 1,000 impressions, for comparing demand sources |
| **EBU R128** | European loudness standard used to normalize creatives ([standards](standards.md#ebu-r128)) |
| **Entry ID** (roadmap entry) | `Rn.m`, the permanent ID of one [ROADMAP](../../ROADMAP.md) entry, which is one Spec Kit feature; cite it instead of milestone names |
| **`event_id`** | Unique ID of one ad decision. With the beacon type it forms the dedupe key, and it is the Kafka key of `beacons.*` ([ADR 0006](../adr/0006-event-keying-and-dedupe.md)) |
| **Exchange** | A marketplace running auctions between sellers and many buyers |
| **Fill rate** | Share of ad requests that returned an ad |
| **Flight** | The start and end dates of a campaign or line item |
| **Floor** | Minimum acceptable price in an auction; stored as `floorCpmMicros` ([R3.3](../../ROADMAP.md#m3-programmatic)) |
| **Frequency cap** | Maximum number of times one listener hears an ad in a time window ([Frequency caps](../../ARCHITECTURE.md#frequency-caps)) |
| **GIVT / SIVT** | General and sophisticated invalid traffic. `stream-workers` filters GIVT (known bots, data-center IPs) from [R1.8](../../ROADMAP.md#m1-direct-sold-loop); rate-based SIVT comes post-MVP ([R9.5](../../ROADMAP.md#m9-data-identity-and-measurement), [standards](standards.md#invalid-traffic)) |
| **Golden fixture** | A checked-in VAST or OpenRTB sample that pure packages and their ports are tested against (`packages/testkit`, [R0.1](../../ROADMAP.md#r0-foundations)) |
| **GPP** | IAB Global Privacy Platform: carries consent signals, mainly for US state laws ([standards](standards.md#privacy)) |
| **Grace period** | Time after the end of an account's local day before it closes; at least the token maximum age ([ADR 0009](../adr/0009-billing-from-deduplicated-events.md)) |
| **HLS** | HTTP Live Streaming: playlist-based streaming format used for live audio ([standards](standards.md#hls)) |
| **Hot path** | Defined in the [constitution's Definitions](../../.specify/memory/constitution.md#definitions) |
| **House ad / house line item** | A line item with no paid budget (also called unbudgeted) carrying the publisher's own promo. It needs no budget lease, so it keeps serving when Valkey is down and fills when no paid line item is eligible ([R1.1](../../ROADMAP.md#m1-direct-sold-loop), [Failure policy](../../ARCHITECTURE.md#failure-policy)) |
| **Impression** | An ad that actually started playing; the unit everything is counted and billed in. For podcasts, a download that meets IAB Podcast Measurement rules, not a confirmed play ([flow 3](../../ARCHITECTURE.md#3-events)) |
| **Incremental rollup** | Hourly and daily ClickHouse materialized views that feed reports only and may briefly overcount late duplicates ([Data](../../ARCHITECTURE.md#data), [ADR 0009](../adr/0009-billing-from-deduplicated-events.md)) |
| **Inventory** | The ad slots a publisher has to sell |
| **IO** | Insertion order: a direct-sold contract |
| **IVT** | Invalid traffic: bots, data centers, fraud. See GIVT / SIVT |
| **Job table** | The Postgres table of durable background jobs, claimed with `SKIP LOCKED`, with attempts, backoff and a dead state ([ADR 0004](../adr/0004-postgres-outbox-and-job-table.md), [R0.4](../../ROADMAP.md#r0-foundations)) |
| **Ledger** | Append-only per-account money record written by the daily close; amounts in micros ([R2.5](../../ROADMAP.md#m2-delivery-control), [ADR 0009](../adr/0009-billing-from-deduplicated-events.md)) |
| **Line item** | The unit of delivery inside a campaign: budget, targeting, flight, pacing ([Domain model](../../ARCHITECTURE.md#domain-model)) |
| **Listener ID** | The identifier `packages/identity` resolves for frequency caps and reach ([Listener identity](../../ARCHITECTURE.md#listener-identity)) |
| **Micros** | Integer millionths of the account's currency unit; every amount in open-sirius uses them ([ADR 0010](../adr/0010-money-as-integer-micros.md)) |
| **MOCK marker** | `// MOCK(Rx.y): …` comment on dummy code, naming the entry that replaces it ([ROADMAP](../../ROADMAP.md#how-to-use-it)) |
| **`nurl` / `lurl`** | OpenRTB win and loss notice URLs, called by `rtb-gateway` ([R3.2](../../ROADMAP.md#m3-programmatic)) |
| **OMID** | IAB Open Measurement interface, replacing VPAID's measurement role |
| **Outbox** | A Postgres table written in the same transaction as a change, so the change is reliably published later ([ADR 0004](../adr/0004-postgres-outbox-and-job-table.md), [R0.3](../../ROADMAP.md#r0-foundations)) |
| **Overspend bound** | The most a line item can spend past its budget because of leases and ads in flight ([Budget leases](../../ARCHITECTURE.md#budget-leases)) |
| **Pacing** | Spreading spend across a flight. In open-sirius, `pacing-controller` sets a throttle per line item ([flow 4](../../ARCHITECTURE.md#4-pacing-and-billing)) |
| **Pacing throttle** | The probability (0–1) that a line item may compete for a request, written to `pace:{li}` by `pacing-controller` ([State and counters](../../ARCHITECTURE.md#state-and-counters), [R2.3](../../ROADMAP.md#m2-delivery-control)) |
| **Per request** | Defined in the [constitution's Definitions](../../.specify/memory/constitution.md#definitions) |
| **PMP** | Private marketplace: an auction for invited buyers only |
| **Preferred deal** | Fixed price, first look for one buyer, no obligation to buy |
| **Programmatic guaranteed** | Fixed price and volume, delivered through RTB; not scheduled in open-sirius ([Ad tech 101](ad-tech-101.md#how-ads-are-sold)) |
| **Quartile** | Beacons at 25%, 50% and 75% of the ad, used to measure listen-through |
| **Raw events** | Every accepted beacon, on `beacons.raw`, before dedupe and filtering ([Kafka topics](../../ARCHITECTURE.md#kafka-topics)) |
| **Reconciled rollup** | Per-account, per-day totals that the daily close recomputes from ClickHouse raw events grouped by `(event_id, beacon_type)`; the only input to the ledger ([ADR 0009](../adr/0009-billing-from-deduplicated-events.md)) |
| **Rendition** | One transcoded, loudness-normalized file of a creative ([flow 6](../../ARCHITECTURE.md#6-creative-upload-and-renditions), [R4.1](../../ROADMAP.md#m4-audio-delivery)) |
| **RTB** | Real-time bidding: an auction per impression |
| **sellers.json** | File published by a seller or exchange listing its sellers, so buyers can verify the supply chain ([R3.5](../../ROADMAP.md#m3-programmatic)) |
| **SIMID** | IAB spec for interactive ads, replacing VPAID's interactive role |
| **Snapshot** | A prebuilt, versioned decision index stored in MinIO and loaded into the memory of `ad-server` and, from R3.3, `rtb-gateway` (deals, floors). The Valkey pointer `snapshot:latest` names the current version; rollback moves it ([ADR 0002](../adr/0002-snapshots-in-object-storage.md)) |
| **Spec** | A Spec Kit feature folder `specs/NNN-name/` (`spec.md`, `plan.md`, `tasks.md`) for one roadmap entry ([ADR 0008](../adr/0008-spec-driven-development.md)) |
| **SSAI** | Server-side ad insertion: a server stitches the ad into the stream |
| **SSP** | Supply-side platform: sells a publisher's inventory to many buyers |
| **State** | Defined in the [constitution's Definitions](../../.specify/memory/constitution.md#definitions); its owners are in [State and counters](../../ARCHITECTURE.md#state-and-counters) |
| **SupplyChain (`schain`)** | OpenRTB object listing every seller a bid request passed through ([R3.5](../../ROADMAP.md#m3-programmatic)) |
| **TCF** | IAB Transparency and Consent Framework, for GDPR consent in Europe ([standards](standards.md#privacy)) |
| **Tenant** | The advertiser account, for billing and reporting; publishers own zones. Isolation beyond that is [R11.7](../../ROADMAP.md#m11-yield-money-and-enterprise) ([Domain model](../../ARCHITECTURE.md#domain-model)) |
| **Throttle** | See pacing throttle |
| **`tmax`** | Maximum time, in milliseconds, a bid request allows for a response ([standards](standards.md#openrtb-26)) |
| **Token maximum age** | How old a tracking token may be before `tracker` rejects it; bounds in-flight ads and the grace period ([ADR 0009](../adr/0009-billing-from-deduplicated-events.md), [R0.6](../../ROADMAP.md#r0-foundations)) |
| **Tracking token** | The token `ad-server` signs and puts in every tracking URL: `event_id`, line item, creative, zone, listener, price, issue time and, for RTB wins, `burl`. `tracker` rejects it when tampered or older than its maximum age (`packages/events`, [R0.6](../../ROADMAP.md#r0-foundations), [ADR 0009](../adr/0009-billing-from-deduplicated-events.md)) |
| **VAST** | IAB Video Ad Serving Template: the XML that tells a player which ad to play and which beacons to fire. Also used for audio ([standards](standards.md#vast-4x)) |
| **VAST wrapper** | VAST that points to another VAST document; a winning DSP's `adm` is wrapped in ours so our beacons fire ([R3.2](../../ROADMAP.md#m3-programmatic)) |
| **Yield** | Revenue a publisher earns from its inventory |
| **Zone** | A publisher's ad placement that ad requests name (`GET /vast?zone=…`); line items target zones ([Domain model](../../ARCHITECTURE.md#domain-model)) |
