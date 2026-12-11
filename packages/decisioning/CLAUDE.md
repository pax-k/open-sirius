# decisioning: agent notes

Pure package with the ad decision logic (eligibility, ranking, competitive separation) and the
snapshot index format; exports and purpose are in the TSDoc header of [src/index.ts](src/index.ts).

## Rules here

- No I/O in `src`: no clocks, no `Math.random`, no network, no globals. Everything comes in as
  arguments, including `DecisionContext.random()` ([constitution IV](../../.specify/memory/constitution.md#iv-pure-core-thin-apps), [ADR 0001](../../docs/adr/0001-bun-monorepo-with-pure-core.md)).
- Imports only other pure or contract packages (today `@open-sirius/schema`); never an app, an
  adapter package or `packages/testkit` ([constitution IV](../../.specify/memory/constitution.md#iv-pure-core-thin-apps)).
- This is the home of the snapshot index format (`DecisionIndex`). Change it here first, in the plan
  of the feature that needs it, and keep its contract test here; `snapshot-builder` writes it and
  `ad-server` loads it ([constitution V](../../.specify/memory/constitution.md#v-contracts-before-code), [ADR 0002](../../docs/adr/0002-snapshots-in-object-storage.md)).
- This code runs per request in `ad-server`, inside the direct-sold budget
  ([latency budgets](../../ARCHITECTURE.md#latency-budgets)). Keep work proportional to the zone's
  candidates; precompute in `buildIndex`, not in `decide`.
- Ranking follows [Decision priority](../../ARCHITECTURE.md#decision-priority). Prices are
  `cpmMicros` integers ([ADR 0010](../../docs/adr/0010-money-as-integer-micros.md)).
- Budget, cap and throttle answers come from `DecisionContext`; a decision is never spend
  ([constitution II](../../.specify/memory/constitution.md#ii-impressions-are-the-source-of-truth)).

## Working on it

- Entries: R1.3 (index format), R1.5 (rotation, house ads), R1.6 (geo and device rules), R3.3
  (deals) in [ROADMAP.md](../../ROADMAP.md#m1-direct-sold-loop). Markers:
  `grep -rn "MOCK(" packages/decisioning/src`
- Tests: `bun test packages/decisioning`. Unit tests only, with an injected `random()` so results
  are deterministic ([docs/testing.md](../../docs/testing.md#unit-tests)). Shared sample line items
  live in `packages/testkit`, which imports this package (not the other way round).
- The index must stay portable if `ad-server` is ever ported (ADR 0001): keep it plain data, no
  classes or Maps in `DecisionIndex`.
