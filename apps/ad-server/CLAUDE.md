# ad-server: agent notes

Hot-path app: picks an ad for a zone and returns VAST whose tracking URLs carry a signed token. Endpoints, run commands and current mocks are in [README.md](README.md).

## Rules here

- Per request: no Postgres, ClickHouse or LLM calls. Read only the in-memory index and Valkey (one pipelined `MGET` for caps, the lease script when a lease runs out); call only `rtb-gateway`. Snapshots, geo-IP and other reference data load at startup or in the background ([constitution I](../../.specify/memory/constitution.md#i-hot-path-stays-hot)).
- Budget: direct-sold decision p99 < 15 ms; with RTB, one deadline from `tmax` or `x-deadline-ms`, passing `min(own timeout, remaining − safety margin)` to `rtb-gateway` ([latency budgets](../../ARCHITECTURE.md#latency-budgets)). Every per-request dependency gets a timeout and circuit breaker from `packages/deadline` ([constitution VI](../../.specify/memory/constitution.md#vi-stated-failure-behavior)).
- The only state it writes is budget lease grants in Valkey (R2.4). Spend and cap counters belong to `stream-workers`; never increment them here ([state and counters](../../ARCHITECTURE.md#state-and-counters), [budget leases](../../ARCHITECTURE.md#budget-leases)).
- A decision is never spend: drawing down a lease is a reservation ([constitution II](../../.specify/memory/constitution.md#ii-impressions-are-the-source-of-truth)). For RTB wins, `burl` goes inside the signed token, never into a URL the player fires (R3.4).
- Keep ad logic out of the app: selection is `packages/decisioning`, lease keys and Lua in `packages/pacing`, listener ID in `packages/identity`, the token in `packages/events`, VAST in `packages/vast` ([constitution IV](../../.specify/memory/constitution.md#iv-pure-core-thin-apps), [V](../../.specify/memory/constitution.md#v-contracts-before-code)). Never import another app.
- Failure: caps fail open, leases fail closed for paid line items (house ads keep serving), a stale snapshot keeps serving ([failure policy](../../ARCHITECTURE.md#failure-policy)).

## Working on it

- Roadmap: R1.4, R1.5, R1.6, R2.1, R2.2, R2.3, R2.4, R3.1, R3.2 ([ROADMAP.md](../../ROADMAP.md)). Markers: `grep -rn "MOCK(" apps/ad-server/src`.
- Tests: `bun test apps/ad-server`. Unit tests in `src/app.test.ts` call `app.request(...)`; a change to VAST output also updates the golden fixtures in `packages/testkit` ([testing](../../docs/testing.md#golden-fixtures)). Per-request changes state their budget in the plan and are checked with the latency histograms (R0.7).
- Flows: [ad request](../../ARCHITECTURE.md#2-ad-request), [snapshot load](../../ARCHITECTURE.md#1-control-plane--hot-path), [decision priority](../../ARCHITECTURE.md#decision-priority).
- Never call auth from here: Better Auth sessions are for control-plane APIs only ([ADR 0011](../../docs/adr/0011-better-auth-for-control-plane.md)).
