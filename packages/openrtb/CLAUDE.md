# openrtb: agent notes

Contract package for the OpenRTB 2.6 wire format (the subset open-sirius uses) and the auction
helpers; exports and purpose are in the TSDoc header of [src/index.ts](src/index.ts).

## Rules here

- Home of the OpenRTB wire format, per [standards.md](../../docs/domain/standards.md#openrtb-26).
  DSPs are the consumers; golden fixtures and the mock DSPs in `apps/sim` stand in for them
  ([constitution V](../../.specify/memory/constitution.md#v-contracts-before-code)).
- Any change to bid-request output adds or updates golden fixtures in `packages/testkit`
  ([constitution IV](../../.specify/memory/constitution.md#iv-pure-core-thin-apps), [golden fixtures](../../docs/testing.md#golden-fixtures));
  OpenRTB goldens start with R3.1.
- Prices here are OpenRTB float CPMs. Convert to integer micros with `cpmToMicros` at the
  `rtb-gateway` boundary; nothing past that boundary carries a float price
  ([ADR 0010](../../docs/adr/0010-money-as-integer-micros.md)).
- An auction win is not spend: `burl` fires on the clean impression, never on the win
  ([constitution II](../../.specify/memory/constitution.md#ii-impressions-are-the-source-of-truth)).
- Pure: no I/O. DSP calls, `tmax` and breakers belong in `rtb-gateway` with `packages/deadline`
  ([constitution I](../../.specify/memory/constitution.md#i-hot-path-stays-hot), [failure policy](../../ARCHITECTURE.md#failure-policy)).

## Working on it

- Entries: R3.1 (validated types, request goldens), R3.2 (auction), R3.3 (deals and floors), R3.5
  (`source.schain`) in [ROADMAP.md](../../ROADMAP.md#m3-programmatic). Markers:
  `grep -rn "MOCK(" packages/openrtb/src`
- Tests: `bun test packages/openrtb`. Unit tests now; golden fixtures from R3.1
  ([docs/testing.md](../../docs/testing.md#kinds-of-test)).
- Consumers today: `apps/rtb-gateway`, `apps/sim` (mock DSPs) and `packages/testkit`. A type change
  needs `bun run typecheck` across them.
