# pacing: agent notes

Pure package with the pacing math: budget lease grants and sizing, the throttle controller and the
frequency-cap key layout; exports and purpose are in the TSDoc header of [src/index.ts](src/index.ts).

## Rules here

- No I/O in `src`: pass time in as `nowMs` and state in as arguments. Only `*.integration.test.ts`
  files may talk to Valkey ([constitution IV](../../.specify/memory/constitution.md#iv-pure-core-thin-apps), [docs/testing.md](../../docs/testing.md#unit-tests)).
- This is the home of the Valkey key layouts (`capKey()` today; `lease:{li}`, `spend:{li}`,
  `pace:{li}` as their entries land) and the lease Lua script (R2.4). Change a layout here first and
  give it a contract test both writer and reader run ([constitution V](../../.specify/memory/constitution.md#v-contracts-before-code)).
- This package computes; it writes nothing. The writers of each key are fixed in
  [State and counters](../../ARCHITECTURE.md#state-and-counters) (`ad-server` leases,
  `stream-workers` spend and caps, `pacing-controller` throttles); don't add a second one
  ([constitution III](../../.specify/memory/constitution.md#iii-one-writer-per-piece-of-state)).
- Spend and cap inputs come from clean impressions only; a lease is a reservation, not spend
  ([constitution II](../../.specify/memory/constitution.md#ii-impressions-are-the-source-of-truth), [ADR 0003](../../docs/adr/0003-count-at-impression-with-budget-leases.md)).
- Leases fail closed for paid line items, caps fail open ([failure policy](../../ARCHITECTURE.md#failure-policy)).
  R2.4 must state the overspend bound and its alert ([budget leases](../../ARCHITECTURE.md#budget-leases)).
- Money is integer micros ([ADR 0010](../../docs/adr/0010-money-as-integer-micros.md)); round
  explicitly when a ratio produces micros.

## Working on it

- Entries: R2.2 (cap counters), R2.3 (controller, time zones, day-parts), R2.4 (lease script) in
  [ROADMAP.md](../../ROADMAP.md#m2-delivery-control). Markers: `grep -rn "MOCK(" packages/pacing/src`
- Tests: `bun test packages/pacing` for unit tests. From R2.4, the Lua script and key layouts also
  get Valkey contract tests in `*.integration.test.ts`, run with `bun run test:integration` once R0.1
  adds it ([docs/testing.md](../../docs/testing.md#contract-tests)).
- Cap keys keep the `{listenerId}` hash tag so one `MGET` reads every cap from one shard
  ([frequency caps](../../ARCHITECTURE.md#frequency-caps)).
