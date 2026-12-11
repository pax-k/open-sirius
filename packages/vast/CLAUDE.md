# vast: agent notes

Contract package for the VAST 4.x wire format: the InLine builder and IAB macro expansion; exports
and purpose are in the TSDoc header of [src/index.ts](src/index.ts).

## Rules here

- Home of the VAST wire format, per [standards.md](../../docs/domain/standards.md#vast-4x). Players
  are the consumers, so output is a public contract ([constitution V](../../.specify/memory/constitution.md#v-contracts-before-code)).
- Any change to the XML output adds or updates a golden fixture in `packages/testkit` in the same
  change and says why ([constitution IV](../../.specify/memory/constitution.md#iv-pure-core-thin-apps), [golden fixtures](../../docs/testing.md#golden-fixtures)).
  The fixture harness arrives with R0.1; until then, update the assertions in `src/index.test.ts`.
- Pure: no I/O, no clock. `ad-server` calls it per request inside the direct-sold budget
  ([latency budgets](../../ARCHITECTURE.md#latency-budgets)).
- Escape attribute values and wrap URLs in CDATA, as the builder does; never interpolate raw input.
- R3.2 wraps a DSP's `adm`; wrapper depth is checked on the returned `adm` only, never by fetching
  ([ROADMAP.md](../../ROADMAP.md#m3-programmatic), [constitution I](../../.specify/memory/constitution.md#i-hot-path-stays-hot)).

## Working on it

- Entries: R1.5 (signed tracking URLs in the VAST), R3.2 (wrapper) in
  [ROADMAP.md](../../ROADMAP.md#m3-programmatic). Markers: `grep -rn "MOCK(" packages/vast/src`
- Tests: `bun test packages/vast`. Unit tests now, golden fixtures from R0.1
  ([docs/testing.md](../../docs/testing.md#kinds-of-test)).
- An empty `<VAST/>` means no fill; keep that shape stable, players rely on it.
