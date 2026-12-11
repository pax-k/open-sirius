# deadline: agent notes

Runtime helper package for deadline propagation (`x-deadline-ms`), timeouts and a per-dependency
circuit breaker; not pure, since it reads the clock and uses timers. Exports and purpose are in the
TSDoc header of [src/index.ts](src/index.ts).

## Rules here

- Every synchronous call on the request path (`ssai-stitcher` to `ad-server`, `ad-server` to
  `rtb-gateway`) passes the remaining time as `x-deadline-ms` and uses
  `min(own timeout, remaining - safety margin)`; DSPs get it as `tmax`
  ([constitution I](../../.specify/memory/constitution.md#i-hot-path-stays-hot), [latency budgets](../../ARCHITECTURE.md#latency-budgets)).
- Every dependency called per request gets a timeout and a circuit breaker from this package
  ([constitution VI](../../.specify/memory/constitution.md#vi-stated-failure-behavior)). What the
  caller serves when the breaker is open is in the [failure policy](../../ARCHITECTURE.md#failure-policy).
- Owns only the header name, no contract table row; the budgets themselves live in ARCHITECTURE.md,
  so don't hard-code budget numbers here.
- Per-instance breaker state is memory, not state for constitution III; never persist it.
- Every method takes an optional `now`; tests pass it instead of waiting on real time
  ([docs/testing.md](../../docs/testing.md#unit-tests)).
- No imports of apps or other workspaces.

## Working on it

- Entries: R1.5 (request deadline in `ad-server`), R3.1 (DSP fan-out and breakers), R4.2 (SSAI
  lead time) in [ROADMAP.md](../../ROADMAP.md#m1-direct-sold-loop). It has no MOCK markers today:
  `grep -rn "MOCK(" packages/deadline/src`
- Tests: `bun test packages/deadline`. Unit tests only.
- No app imports it yet; R1.5 is the first consumer.
