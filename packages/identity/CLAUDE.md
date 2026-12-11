# identity: agent notes

Pure package that resolves one listener ID per request in the fixed order of
[Listener identity](../../ARCHITECTURE.md#listener-identity); exports and purpose are in the TSDoc
header of [src/index.ts](src/index.ts).

## Rules here

- No I/O in `src` ([constitution IV](../../.specify/memory/constitution.md#iv-pure-core-thin-apps)).
  R2.1 parses TCF 2.2 / GPP strings here, but the vendor list is loaded in the background by the
  app that uses it and passed in; never fetch or read files from this package
  ([constitution I](../../.specify/memory/constitution.md#i-hot-path-stays-hot)).
- Randomness is injected (`newAnonymousId`); tests pass their own so results are deterministic.
- The resolution order and the consent check before steps 1 and 3 are fixed in
  [ARCHITECTURE.md](../../ARCHITECTURE.md#listener-identity). Change the order there first.
- An IP + user agent ID is for frequency caps only; keep `usableForReach: false` on it
  ([listener identity](../../ARCHITECTURE.md#listener-identity), [standards: privacy](../../docs/domain/standards.md#privacy)).
- Runs per request in `ad-server`, inside the direct-sold budget
  ([latency budgets](../../ARCHITECTURE.md#latency-budgets)).
- Imports no app, adapter package or `packages/testkit`.

## Working on it

- Entry: R2.1 in [ROADMAP.md](../../ROADMAP.md#m2-delivery-control) (consent parsing and the
  no-ID fallback). Markers: `grep -rn "MOCK(" packages/identity/src`
- Tests: `bun test packages/identity`. Unit tests only
  ([docs/testing.md](../../docs/testing.md#unit-tests)).
- Not wired into any app yet; `ad-server` uses it from R2.1 (until then R1.5 uses the app's
  first-party ID).
