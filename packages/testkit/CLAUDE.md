# packages/testkit: agent notes

A test tool package: shared fixtures and sample data today; from R0.1 the golden VAST and OpenRTB files and the golden-fixture harness. Exports are in the [src/index.ts](src/index.ts) header.

## Rules here

- For tests only. Production code (any app or package `src` file that is not a test) never imports it ([constitution VII](../../.specify/memory/constitution.md#vii-replace-mocks-never-extend-them)).
- Golden fixtures stand in for consumers outside the repo (players, DSPs, buyers). A change to `packages/vast` or `packages/openrtb` output adds or updates its fixture here in the same change ([constitution IV](../../.specify/memory/constitution.md#iv-pure-core-thin-apps), [constitution V](../../.specify/memory/constitution.md#v-contracts-before-code)).
- Never update a fixture just to make a test pass; say why the output changed in the review ([docs/testing.md#golden-fixtures](../../docs/testing.md#golden-fixtures)).
- Keep it data and pure helpers: no I/O and no Compose services, so `bun test` needs no infrastructure.
- Fixtures use the real types from `packages/schema`, `packages/decisioning` and `packages/openrtb`; money is integer micros ([ADR 0010](../../docs/adr/0010-money-as-integer-micros.md)).
- In-memory stores and buses belong in the `testing` export of the package whose interface they implement, not here, unless they span packages ([docs/testing.md#test-doubles](../../docs/testing.md#test-doubles)).

## Working on it

- Roadmap entries ([ROADMAP.md](../../ROADMAP.md)): R0.1 (harness and VAST goldens from today's `packages/vast` output), R3.1 (OpenRTB bid-request goldens). Markers: `grep -rn "MOCK(" packages/testkit/src` (none today).
- Tests: `bun test packages/testkit`. Its own tests pin the sample snapshot's decisions; a port of `ad-server` must pass the same checks ([ADR 0001](../../docs/adr/0001-bun-monorepo-with-pure-core.md)).
- Goldens go in `fixtures/vast/` and `fixtures/openrtb/` under this folder, compared byte for byte ([docs/testing.md#golden-fixtures](../../docs/testing.md#golden-fixtures)). The folder does not exist yet.
- A workspace that imports it in tests declares it as a dependency (isolated linker).
