# rtb-gateway: agent notes

Hot-path app: sends OpenRTB 2.6 bid requests to DSPs within the remaining deadline and runs the auction. Endpoints, run commands and current mocks are in [README.md](README.md).

## Rules here

- Per request: no Postgres, ClickHouse or LLM calls. Deals and floors come from the snapshot, loaded in the background (R3.3); DSP endpoints and limits come from service config ([constitution I](../../.specify/memory/constitution.md#i-hot-path-stays-hot), [III](../../.specify/memory/constitution.md#iii-one-writer-per-piece-of-state)).
- Deadline: work within the `x-deadline-ms` from `ad-server`, pass the rest to DSPs as `tmax`, and drop late replies ([latency budgets](../../ARCHITECTURE.md#latency-budgets)).
- Each DSP gets a timeout, a rate limit and a circuit breaker from `packages/deadline`; a slow DSP is skipped until a probe succeeds ([failure policy](../../ARCHITECTURE.md#failure-policy), [constitution VI](../../.specify/memory/constitution.md#vi-stated-failure-behavior)).
- It is the only producer of the sampled `auctions` topic (R3.3), keyed by `request_id`. Auction data never feeds spend or billing, and winning is never a reason to fire `burl` ([Kafka topics](../../ARCHITECTURE.md#kafka-topics), [constitution II](../../.specify/memory/constitution.md#ii-impressions-are-the-source-of-truth)).
- The wire format lives in `packages/openrtb`; import it, don't redeclare types. A change to bid-request output updates the OpenRTB golden fixtures in `packages/testkit` ([constitution IV](../../.specify/memory/constitution.md#iv-pure-core-thin-apps), [V](../../.specify/memory/constitution.md#v-contracts-before-code)).
- Never import another app: `apps/sim` is reached over HTTP as a DSP, not imported.

## Working on it

- Roadmap: R3.1, R3.2, R3.3, R3.4, R3.5 ([ROADMAP.md](../../ROADMAP.md#m3-programmatic)). Markers: `grep -rn "MOCK(" apps/rtb-gateway/src`.
- Tests: `bun test apps/rtb-gateway`. Unit tests call `app.request(...)`; the mock DSPs in `apps/sim` stand in for real DSPs in acceptance tests ([testing](../../docs/testing.md#kinds-of-test)).
- Flow: [ad request](../../ARCHITECTURE.md#2-ad-request) and [decision priority](../../ARCHITECTURE.md#decision-priority). Standard: [OpenRTB 2.6](../../docs/domain/standards.md#openrtb-26).
