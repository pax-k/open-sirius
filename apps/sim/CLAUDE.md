# sim: agent notes

Test tool: the mock DSPs `rtb-gateway` auctions against, a simulated listener and, later, the load generator. Endpoints, run commands and current simplifications are in [README.md](README.md).

## Rules here

- This is test tooling, not production code: mock behaviour is allowed here, and its `MOCK(...)` markers mark simulator simplifications, not production mocks ([constitution VII](../../.specify/memory/constitution.md#vii-replace-mocks-never-extend-them)).
- It stands in for consumers outside the repo (real DSPs, players), so its bids and requests must follow the wire formats in `packages/openrtb` and `packages/vast`; import them, don't redeclare them ([constitution V](../../.specify/memory/constitution.md#v-contracts-before-code)).
- Production code never imports `sim`, and `sim` never imports another app; it reaches `ad-server` and `tracker` over HTTP through `serviceUrl` from `packages/config` ([constitution IV](../../.specify/memory/constitution.md#iv-pure-core-thin-apps)).
- Mock bids use `.invalid` hosts so nothing is fired by accident; keep that until R3.4 adds real `burl` behaviour.
- It writes no state ([apps](../../ARCHITECTURE.md#apps)).

## Working on it

- Roadmap: R1.10, R2.7, R3.1, R3.3, R3.4, and the acceptance entries R3.6 and R4.5 ([ROADMAP.md](../../ROADMAP.md)). Markers: `grep -rn "MOCK(" apps/sim/src`.
- Tests: `bun test apps/sim`. Milestone acceptance scenarios and the load generator live here and run against Compose with `bun run test:integration` (R0.1) ([testing](../../docs/testing.md#kinds-of-test)).
- `bun run listen` (`src/listener.ts`) needs `ad-server` running.
